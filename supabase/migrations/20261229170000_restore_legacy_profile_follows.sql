-- Issue #153: preserve legacy card subscriptions whose target card owner had no
-- public.profiles row when 20261212180000_profile_page_and_follows.sql copied
-- studio_follows into profile_follows.
--
-- That copy joined studio_cards.owner_id through public.profiles, so a legacy
-- follow was silently dropped whenever the followed card owner had an account
-- and a card but had not initialized a profile yet. This forward repair leaves
-- the already-applied migration unchanged.
--
-- A missing profile_follows row is not enough to restore a pair. After the
-- original copy, unfollowing deletes only the profile edge and leaves
-- studio_follows in place, so replaying every missing legacy pair would
-- resurrect intentional unfollows. A pair is demonstrably skipped only when
-- the target owner still has no profile: the original copy required that
-- profile row, and profile_follows.target references public.profiles(id), so
-- that owner could never have received a copied or later profile follow.
-- Missing pairs whose target already has a profile are left unchanged.
--
-- The repair then:
--   1. records those skipped follower-target pairs;
--   2. creates profile rows only for the skipped card owners, copying the same
--      account metadata fields used at login rather than inserting id-only
--      public profiles;
--   3. inserts the skipped follows;
--   4. fails loudly if any recorded skipped pair is still missing.
-- Followers and unrelated accounts do not receive new profile rows. Re-running
-- the migration is a no-op once those owners have profiles.
--
-- Visibility policy for legacy private-card owners:
-- resolve_public_profile_route returns any public.profiles row by UUID, and by
-- the handle assigned on insert, so creating a profile makes that account's
-- identity and profile activity readable by signed-out visitors. An owner whose
-- card was never published has no public presence today, so the repair does not
-- create a profile for an owner who has no published card. Only skipped owners
-- with at least one published card get a profile and have their skipped follows
-- restored. Skipped follows of private-only owners stay in studio_follows and
-- are counted in a notice so they can be reconciled manually.

do $$
declare
  skipped_count bigint;
  private_only_owner_count bigint;
  private_only_follow_count bigint;
  missing_count bigint;
  unresolved_count bigint;
  candidate record;
begin
  drop table if exists pg_temp.skipped_legacy_profile_follows;

  create temporary table skipped_legacy_profile_follows (
    follower uuid not null,
    target uuid not null,
    primary key (follower, target)
  ) on commit drop;

  insert into skipped_legacy_profile_follows (follower, target)
  select distinct f.follower, c.owner_id
  from public.studio_follows f
  join public.studio_cards c on c.slug = f.target
  join auth.users owner_account on owner_account.id = c.owner_id
  join auth.users follower_account on follower_account.id = f.follower
  where f.follower <> c.owner_id
    and not exists (
      select 1
      from public.profiles p
      where p.id = c.owner_id
    )
    -- Only owners with a published card already have a public presence.
    and exists (
      select 1
      from public.studio_cards published_card
      where published_card.owner_id = c.owner_id
        and published_card.published
    );

  -- Owners of skipped follows need a profile because profile_follows.target
  -- references public.profiles(id). Populate username, display_name, and
  -- avatar_url from auth metadata using the same keys as login initialization.
  -- Leave username null when it would collide so the unique constraint cannot
  -- abort the repair. Each metadata key is trimmed and blank values are treated
  -- as missing before the fallback, matching login initialization.
  -- Insert one owner at a time so a username committed by a concurrent login
  -- after the collision check raises a unique violation that can be retried
  -- with a null username instead of aborting the whole repair.
  for candidate in
    select distinct
      u.id,
      coalesce(
        nullif(btrim(u.raw_user_meta_data ->> 'user_name'), ''),
        nullif(btrim(u.raw_user_meta_data ->> 'preferred_username'), '')
      ) as username,
      coalesce(
        nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), ''),
        nullif(btrim(coalesce(u.raw_user_meta_data ->> 'name', '')), ''),
        coalesce(
          nullif(btrim(u.raw_user_meta_data ->> 'user_name'), ''),
          nullif(btrim(u.raw_user_meta_data ->> 'preferred_username'), '')
        )
      ) as display_name,
      coalesce(
        nullif(btrim(coalesce(u.raw_user_meta_data ->> 'avatar_url', '')), ''),
        nullif(btrim(coalesce(u.raw_user_meta_data ->> 'picture', '')), '')
      ) as avatar_url
    from skipped_legacy_profile_follows s
    join auth.users u on u.id = s.target
  loop
    begin
      insert into public.profiles (id, username, display_name, avatar_url)
      select
      candidate.id,
      case
        when candidate.username is not null
         and not exists (
           select 1
           from public.profiles existing
           where existing.username = candidate.username
         )
         and not exists (
           select 1
           from skipped_legacy_profile_follows other_skip
           join auth.users other_user on other_user.id = other_skip.target
           where other_skip.target <> candidate.id
             and coalesce(
               nullif(btrim(other_user.raw_user_meta_data ->> 'user_name'), ''),
               nullif(btrim(other_user.raw_user_meta_data ->> 'preferred_username'), '')
             ) = candidate.username
         )
        then candidate.username
        else null
      end,
      candidate.display_name,
      candidate.avatar_url
      from (select candidate.id, candidate.username, candidate.display_name, candidate.avatar_url) c
      where not exists (
        select 1
        from public.profiles p
        where p.id = candidate.id
      )
      on conflict (id) do nothing;
    exception when unique_violation then
      insert into public.profiles (id, username, display_name, avatar_url)
      values (candidate.id, null, candidate.display_name, candidate.avatar_url)
      on conflict (id) do nothing;
    end;
  end loop;

  insert into public.profile_follows (follower, target)
  select s.follower, s.target
  from skipped_legacy_profile_follows s
  join public.profiles p on p.id = s.target
  on conflict (follower, target) do nothing;

  select count(*) into skipped_count
  from skipped_legacy_profile_follows;

  select count(*) into missing_count
  from skipped_legacy_profile_follows s
  where not exists (
    select 1
    from public.profile_follows pf
    where pf.follower = s.follower
      and pf.target = s.target
  );

  if missing_count > 0 then
    raise exception
      'legacy follow repair incomplete: % of % skipped legacy follows are missing from profile_follows',
      missing_count, skipped_count;
  end if;

  -- Legacy follows that are still missing but whose card owner now has a
  -- profile are left unchanged: they include intentional unfollows, which
  -- cannot be told apart from follows dropped before the owner logged in.
  -- Report them so they can be reconciled manually.
  select count(*) into unresolved_count
  from (
    select distinct f.follower, c.owner_id
    from public.studio_follows f
    join public.studio_cards c on c.slug = f.target
    join auth.users owner_account on owner_account.id = c.owner_id
    join auth.users follower_account on follower_account.id = f.follower
    join public.profiles p on p.id = c.owner_id
    where f.follower <> c.owner_id
      and not exists (
        select 1
        from public.profile_follows pf
        where pf.follower = f.follower
          and pf.target = c.owner_id
      )
  ) unresolved;

  raise notice
    'legacy follow repair verified: % skipped legacy follows present in profile_follows',
    skipped_count;
  raise notice
    'legacy follow repair: % missing legacy follows target an owner who now has a profile and were left unchanged for reconciliation (includes intentional unfollows)',
    unresolved_count;

  -- Skipped follows whose target owner has no profile and no published card
  -- are deliberately not restored, so the repair does not publish a profile
  -- for an owner whose card was never public.
  select count(distinct c.owner_id), count(*)
    into private_only_owner_count, private_only_follow_count
  from (
    select distinct f.follower, c.owner_id
    from public.studio_follows f
    join public.studio_cards c on c.slug = f.target
    join auth.users owner_account on owner_account.id = c.owner_id
    join auth.users follower_account on follower_account.id = f.follower
    where f.follower <> c.owner_id
      and not exists (
        select 1
        from public.profiles p
        where p.id = c.owner_id
      )
      and not exists (
        select 1
        from public.studio_cards published_card
        where published_card.owner_id = c.owner_id
          and published_card.published
      )
  ) c;

  raise notice
    'legacy follow repair: % skipped legacy follows of % private-only owners without a profile were left unchanged so those owners stay private',
    private_only_follow_count, private_only_owner_count;
end $$;
