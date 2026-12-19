create table public.referral_links (
    code uuid primary key default gen_random_uuid(),
    owner_id uuid not null unique references auth.users(id) on delete cascade,
    created_at timestamptz not null default now()
);

create table public.referral_visits (
    code uuid not null references public.referral_links(code) on delete cascade,
    browser_id uuid not null,
    visited_at timestamptz not null default now(),
    primary key (code, browser_id)
);

create table public.referred_signups (
    user_id uuid primary key references auth.users(id) on delete cascade,
    code uuid not null references public.referral_links(code) on delete cascade,
    signed_up_at timestamptz not null
);

create index referred_signups_code_idx on public.referred_signups (code);

alter table public.referral_links enable row level security;
alter table public.referral_visits enable row level security;
alter table public.referred_signups enable row level security;
revoke all on public.referral_links, public.referral_visits, public.referred_signups
    from public, anon, authenticated, service_role;
grant select on public.referral_links, public.referral_visits, public.referred_signups to service_role;
grant insert on public.referral_visits to service_role;

create function public.get_or_create_referral_code()
returns uuid
language sql
security definer
set search_path = ''
as $$
    insert into public.referral_links (owner_id)
    select auth.uid() where auth.uid() is not null
    on conflict (owner_id) do update set owner_id = excluded.owner_id
    returning code;
$$;

create function public.record_referral_visit(p_code uuid, p_browser_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if not exists (select 1 from public.referral_links where code = p_code) then
        return false;
    end if;
    insert into public.referral_visits (code, browser_id) values (p_code, p_browser_id)
    on conflict (code, browser_id) do nothing;
    return true;
end;
$$;

create function public.record_referred_signup(p_code uuid, p_browser_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
    with attributed as (
        insert into public.referred_signups (user_id, code, signed_up_at)
        select account.id, visit.code, account.created_at
        from public.referral_visits as visit
        join public.referral_links as link on link.code = visit.code
        join auth.users as account on account.id = p_user_id
        where visit.code = p_code
          and visit.browser_id = p_browser_id
          and account.id <> link.owner_id
          and account.created_at between visit.visited_at and visit.visited_at + interval '30 days'
        on conflict (user_id) do nothing
        returning 1
    )
    select exists (select 1 from attributed);
$$;

revoke all on function public.get_or_create_referral_code() from public, anon, authenticated, service_role;
grant execute on function public.get_or_create_referral_code() to authenticated;
revoke all on function public.record_referral_visit(uuid, uuid),
    public.record_referred_signup(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.record_referral_visit(uuid, uuid),
    public.record_referred_signup(uuid, uuid, uuid) to service_role;

create view public.referral_analytics with (security_invoker = true) as
select
    link.code,
    link.owner_id,
    coalesce(visits.total, 0) as unique_browsers,
    coalesce(signups.total, 0) as signups
from public.referral_links as link
left join (select code, count(*) as total from public.referral_visits group by code) as visits using (code)
left join (select code, count(*) as total from public.referred_signups group by code) as signups using (code);

create view public.site_signup_daily with (security_barrier = true) as
select
    (account.created_at at time zone 'UTC')::date as day,
    count(*) as signups,
    count(referral.user_id) as referred_signups
from auth.users as account
left join public.referred_signups as referral on referral.user_id = account.id
group by (account.created_at at time zone 'UTC')::date;

revoke all on public.referral_analytics, public.site_signup_daily from public, anon, authenticated, service_role;
grant select on public.referral_analytics, public.site_signup_daily to service_role;
