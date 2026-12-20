drop function public.followed_studio_cards();

create function public.followed_studio_cards()
returns table(slug uuid, username text, display_name text)
language sql stable security definer set search_path=''
as $$
 select c.slug,p.username,left(c.snapshot->>'name',50)
 from public.studio_cards c
 left join public.profiles p on p.id=c.owner_id
 join public.studio_follows f on f.target=c.slug
 where f.follower=auth.uid() and c.published
 order by c.saved_at desc;
$$;
revoke all on function public.followed_studio_cards() from public;
grant execute on function public.followed_studio_cards() to authenticated;

create function public.read_studio_card_by_identifier(identifier text)
returns table(
 slug uuid,username text,snapshot jsonb,saved_at timestamptz,
 followers bigint,following boolean,mine boolean
)
language sql stable security definer set search_path=''
as $$
 select c.slug,p.username,c.snapshot,c.saved_at,
 (select count(*) from public.studio_follows where target=c.slug),
 exists(select from public.studio_follows where target=c.slug and follower=auth.uid()),
 coalesce(c.owner_id=auth.uid(),false)
 from public.studio_cards c
 left join public.profiles p on p.id=c.owner_id
 where c.published and (
   (
     identifier ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and c.slug::text=identifier
   )
   or (
     identifier !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and p.username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'
     and p.username=identifier
   )
 )
 limit 1;
$$;
revoke all on function public.read_studio_card_by_identifier(text) from public;
grant execute on function public.read_studio_card_by_identifier(text) to anon,authenticated;
