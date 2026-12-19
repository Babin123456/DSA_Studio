create table public.profile_handles (
  handle text primary key check (
    handle ~ '^[a-z0-9][a-z0-9._-]{0,59}$'
    and handle !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  is_current boolean not null default true
);

alter table public.profile_handles enable row level security;
revoke all on public.profile_handles from public, anon, authenticated;
create index profile_handles_owner on public.profile_handles(profile_id);
create unique index profile_handles_current_owner on public.profile_handles(profile_id)
  where is_current;
create index profiles_lower_username on public.profiles(lower(username));

-- Keep exact legacy usernames working if two existing spellings differ only by case.
insert into public.profile_handles (handle, profile_id)
select lower(p.username), p.id
from public.profiles p
where p.username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'
  and p.username !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and not exists (
    select from public.profiles other
    where lower(other.username) = lower(p.username) and other.id <> p.id
  );

create function public.initialize_profile_handle() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'
    and new.username !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and not exists (
      select from public.profiles p
      where lower(p.username) = lower(new.username) and p.id <> new.id
    )
  then
    insert into public.profile_handles (handle, profile_id)
      values (lower(new.username), new.id) on conflict (handle) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.initialize_profile_handle() from public, anon, authenticated;
create trigger assign_profile_handle after insert on public.profiles
  for each row execute function public.initialize_profile_handle();

create function public.resolve_public_profile_route(identifier text)
returns table (profile_id uuid, public_handle text)
language sql stable security definer set search_path = ''
as $$
  with matches as (
    select p.id, 1 as priority from public.profiles p
      where p.id = case
        when identifier ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then identifier::uuid
      end
    union all
    select h.profile_id, 2 from public.profile_handles h where h.handle = lower(identifier)
    union all
    select c.owner_id, 3 from public.studio_cards c where c.published and c.slug = case
        when identifier ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then identifier::uuid
      end
    union all
    select p.id, 4 from public.profiles p
      where p.username = identifier
        and identifier !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  )
  select p.id, h.handle
  from (select id from matches order by priority limit 1) winner
  join public.profiles p on p.id = winner.id
  left join public.profile_handles h on h.profile_id = p.id and h.is_current;
$$;
revoke all on function public.resolve_public_profile_route(text) from public;
grant execute on function public.resolve_public_profile_route(text) to anon, authenticated;

create function public.update_my_public_profile(
  new_display_name text,
  new_bio text,
  new_handle text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  requested_handle text := nullif(lower(btrim(new_handle)), '');
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authentication required.';
  end if;
  if length(btrim(new_display_name)) > 50 or length(btrim(new_bio)) > 300 then
    raise invalid_parameter_value using message = 'Profile details are too long.';
  end if;
  update public.profiles
  set display_name = nullif(btrim(new_display_name), ''), bio = nullif(btrim(new_bio), '')
  where id = owner_id;
  if not found then
    raise no_data_found using message = 'Profile not found.';
  end if;
  if requested_handle is null then return; end if;
  if requested_handle !~ '^[a-z0-9][a-z0-9._-]{0,59}$'
    or requested_handle ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise invalid_parameter_value using message = 'Choose a valid profile handle.';
  end if;
  if exists (
    select from public.profiles p where lower(p.username) = requested_handle and p.id <> owner_id
  ) then
    raise unique_violation using message = 'That profile handle is already taken.';
  end if;

  -- The profile update above locks this owner's row until the handle change commits.
  update public.profile_handles set is_current = false
  where profile_id = owner_id and is_current and handle <> requested_handle;
  insert into public.profile_handles as h (handle, profile_id)
  values (requested_handle, owner_id)
  on conflict (handle) do update set is_current = true where h.profile_id = owner_id;
  if not found then
    raise unique_violation using message = 'That profile handle is already taken.';
  end if;
end;
$$;
revoke all on function public.update_my_public_profile(text, text, text) from public, anon;
grant execute on function public.update_my_public_profile(text, text, text) to authenticated;
