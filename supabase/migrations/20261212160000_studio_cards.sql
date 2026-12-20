-- Only a deliberate snapshot is shareable. Keep profiles and progress owner-only.
create table public.studio_cards (
 owner_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
 slug uuid unique not null default gen_random_uuid(),
 published boolean not null default false,
 snapshot jsonb not null check (jsonb_typeof(snapshot)='object' and octet_length(snapshot::text) <= 160000),
 saved_at timestamptz not null default now()
);
create table public.studio_follows (
 follower uuid references auth.users(id) on delete cascade default auth.uid(),
 target uuid references public.studio_cards(slug) on delete cascade,
 primary key (follower,target)
);
create index studio_follows_target on public.studio_follows(target);
alter table public.studio_cards enable row level security;
alter table public.studio_follows enable row level security;
revoke all on public.studio_cards,public.studio_follows from public,anon,authenticated;
grant select, insert(owner_id,snapshot,published), update(owner_id,snapshot,published) on public.studio_cards to authenticated;
grant select, insert(target), delete on public.studio_follows to authenticated;
create policy own_cards on public.studio_cards for all to authenticated
 using (owner_id=auth.uid()) with check (owner_id=auth.uid());
create policy own_subscriptions on public.studio_follows for select to authenticated using(follower=auth.uid());
create policy unsubscribe on public.studio_follows for delete to authenticated using(follower=auth.uid());

create function public.stamp_studio_card() returns trigger language plpgsql set search_path='' as $$
begin
 new.saved_at=now();
 return new;
end $$;
create trigger stamp_studio_card before update on public.studio_cards
 for each row execute function public.stamp_studio_card();

create function public.read_studio_card(card_id uuid) returns table(
 snapshot jsonb,saved_at timestamptz,followers bigint,following boolean,mine boolean
) language sql stable security definer set search_path='' as $$
 select c.snapshot,c.saved_at,
 (select count(*) from public.studio_follows where target=c.slug),
 exists(select from public.studio_follows where target=c.slug and follower=auth.uid()),
 coalesce(c.owner_id=auth.uid(),false)
 from public.studio_cards c where c.slug=card_id and c.published;
$$;
revoke all on function public.read_studio_card(uuid) from public;
grant execute on function public.read_studio_card(uuid) to anon, authenticated;
create policy subscribe on public.studio_follows for insert to authenticated
 with check (follower=auth.uid() and exists(select from public.read_studio_card(target) where not mine));

create function public.followed_studio_cards() returns table(slug uuid, display_name text)
 language sql stable security definer set search_path='' as $$
 select c.slug,left(c.snapshot->>'name',50) from public.studio_cards c
 join public.studio_follows f on f.target=c.slug
 where f.follower=auth.uid() and c.published order by c.saved_at desc;
$$;
revoke all on function public.followed_studio_cards() from public;
grant execute on function public.followed_studio_cards() to authenticated;
