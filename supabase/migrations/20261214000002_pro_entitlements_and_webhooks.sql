-- Pro entitlements & durable webhook event receipts (Issue #109)

create table if not exists public.pro_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null check (state in ('active', 'pending', 'past_due', 'canceled', 'expired')),
  provider_customer_id text,
  provider_subscription_id text,
  paid_through_at timestamptz,
  last_event_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.billing_webhook_events (
  event_id text primary key,
  event_type text not null,
  user_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null,
  processed_at timestamptz not null default now()
);

alter table public.pro_entitlements enable row level security;
alter table public.billing_webhook_events enable row level security;

create policy "Users can read own Pro entitlement"
  on public.pro_entitlements
  for select
  to authenticated
  using (auth.uid() = user_id);
