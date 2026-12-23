create table public.pro_subscriptions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    mode text not null check (mode in ('test', 'live')),
    plan_id text not null,
    amount_paise integer not null check (amount_paise > 0),
    provider_id text,
    provider_customer_id text,
    status text not null default 'creating' check (status in (
        'creating', 'created', 'authenticated', 'active', 'pending',
        'halted', 'paused', 'cancelled', 'completed', 'expired'
    )),
    checkout_url text,
    checkout_expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    provider_event_at timestamptz,
    next_charge_at timestamptz,
    cancellation_requested_at timestamptz,
    unique (mode, provider_id)
);

create unique index pro_subscriptions_one_open_per_account
on public.pro_subscriptions (mode, user_id)
where status not in ('cancelled', 'completed', 'expired');

create index pro_subscriptions_account_history
on public.pro_subscriptions (user_id, mode, created_at desc);

create table public.pro_billing_events (
    mode text not null check (mode in ('test', 'live')),
    event_id text not null,
    event_type text not null,
    received_at timestamptz not null default now(),
    primary key (mode, event_id)
);

create table public.pro_payments (
    mode text not null check (mode in ('test', 'live')),
    payment_id text not null,
    subscription_id uuid not null references public.pro_subscriptions (id) on delete cascade,
    amount_paise integer not null check (amount_paise > 0),
    paid_through timestamptz not null,
    primary key (mode, payment_id)
);

create index pro_payments_subscription on public.pro_payments (subscription_id, paid_through desc);

create table public.pro_payment_adjustments (
    mode text not null check (mode in ('test', 'live')),
    adjustment_id text not null,
    payment_id text not null,
    refund_paise integer not null default 0 check (refund_paise >= 0),
    blocks_access boolean not null default false,
    occurred_at timestamptz not null,
    primary key (mode, adjustment_id)
);

create index pro_payment_adjustments_payment
on public.pro_payment_adjustments (mode, payment_id);

alter table public.pro_subscriptions enable row level security;
alter table public.pro_billing_events enable row level security;
alter table public.pro_payments enable row level security;
alter table public.pro_payment_adjustments enable row level security;

revoke all on public.pro_subscriptions, public.pro_billing_events, public.pro_payments,
    public.pro_payment_adjustments from public, anon, authenticated;

grant select on public.pro_subscriptions to authenticated;
grant select, insert, update on public.pro_subscriptions to service_role;
grant select, insert on public.pro_billing_events, public.pro_payments to service_role;
grant select, insert, update on public.pro_payment_adjustments to service_role;

create policy "Members can read their subscription history"
on public.pro_subscriptions for select to authenticated
using ((select auth.uid()) = user_id);

create function public.read_pro_paid_through(p_mode text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
    select max(payment.paid_through)
    from public.pro_subscriptions as subscription
    join public.pro_payments as payment
      on payment.subscription_id = subscription.id and payment.mode = subscription.mode
    where subscription.user_id = (select auth.uid()) and subscription.mode = p_mode
      and not exists (
          select 1
          from public.pro_payment_adjustments as adjustment
          where adjustment.mode = payment.mode and adjustment.payment_id = payment.payment_id
          having coalesce(sum(adjustment.refund_paise), 0) >= payment.amount_paise
              or coalesce(bool_or(adjustment.blocks_access), false)
      );
$$;

revoke all on function public.read_pro_paid_through(text) from public, anon, authenticated;
grant execute on function public.read_pro_paid_through(text) to authenticated;

create function public.apply_razorpay_pro_event(
    p_mode text, p_event_id text, p_type text, p_occurred_at timestamptz, p_data jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_subscription public.pro_subscriptions%rowtype;
    v_status text := p_data ->> 'status';
begin
    insert into public.pro_billing_events (mode, event_id, event_type)
    values (p_mode, p_event_id, p_type)
    on conflict do nothing;

    if not found then return; end if;

    if p_type in ('refund', 'dispute') then
        -- A refund or dispute can arrive before the subscription charge.
        insert into public.pro_payment_adjustments as adjustment (
            mode, adjustment_id, payment_id, refund_paise, blocks_access, occurred_at
        )
        values (
            p_mode, p_data ->> 'adjustmentId', p_data ->> 'paymentId',
            coalesce((p_data ->> 'refundPaise')::integer, 0),
            coalesce((p_data ->> 'blocksAccess')::boolean, false), p_occurred_at
        )
        on conflict (mode, adjustment_id) do update set
            blocks_access = excluded.blocks_access,
            occurred_at = excluded.occurred_at
        where excluded.occurred_at > adjustment.occurred_at
           or (excluded.occurred_at = adjustment.occurred_at and not excluded.blocks_access);
        return;
    end if;

    select * into v_subscription from public.pro_subscriptions
    where mode = p_mode and provider_id = p_data ->> 'subscriptionId'
    for update;
    if not found then return; end if;

    if v_subscription.plan_id is distinct from (p_data ->> 'planId') then
        raise exception 'Unexpected Razorpay plan';
    end if;

    if p_type = 'charge' then
        if v_subscription.amount_paise is distinct from (p_data ->> 'amountPaise')::integer
           or (p_data ->> 'currency') is distinct from 'INR' then
            raise exception 'Unexpected Razorpay charge amount or currency';
        end if;

        insert into public.pro_payments (mode, payment_id, subscription_id, amount_paise, paid_through)
        values (
            p_mode, p_data ->> 'paymentId', v_subscription.id,
            v_subscription.amount_paise, (p_data ->> 'paidThrough')::timestamptz
        )
        on conflict (mode, payment_id) do nothing;
    end if;

    -- Terminal state wins over delayed activation. The payment period is tracked separately.
    if v_subscription.status in ('cancelled', 'completed', 'expired') then return; end if;
    if v_subscription.provider_event_at > p_occurred_at
       or (v_subscription.provider_event_at = p_occurred_at
           and v_status not in ('cancelled', 'completed', 'expired')
           and v_subscription.status in ('pending', 'halted', 'paused')) then
        return;
    end if;

    update public.pro_subscriptions
    set status = v_status,
        provider_event_at = p_occurred_at,
        provider_customer_id = coalesce(p_data ->> 'customerId', provider_customer_id),
        next_charge_at = (p_data ->> 'nextChargeAt')::timestamptz
    where id = v_subscription.id;
end;
$$;

revoke all on function public.apply_razorpay_pro_event(text, text, text, timestamptz, jsonb)
from public, anon, authenticated;
grant execute on function public.apply_razorpay_pro_event(text, text, text, timestamptz, jsonb)
to service_role;
