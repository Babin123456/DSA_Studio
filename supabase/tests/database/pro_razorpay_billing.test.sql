begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

insert into auth.users (id, email) values
('00000000-0000-4000-8000-000000000064', 'billing-a@example.com'),
('00000000-0000-4000-8000-000000000065', 'billing-b@example.com');

set local role service_role;

insert into public.pro_subscriptions (
    id, user_id, mode, plan_id, amount_paise, provider_id, status, checkout_expires_at
) values (
    '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000064',
    'test', 'plan_example', 39900, 'sub_example', 'created', now() + interval '30 minutes'
);

select throws_ok(
    $$insert into public.pro_subscriptions (user_id, mode, plan_id, amount_paise, checkout_expires_at)
      values ('00000000-0000-4000-8000-000000000064', 'test', 'plan_example', 39900, now())$$,
    '23505', null, 'Concurrent starts can reserve only one checkout for an account and mode'
);

select public.apply_razorpay_pro_event(
    'test', 'evt_charge', 'charge', '2026-12-19T00:00:00Z',
    '{"subscriptionId":"sub_example","planId":"plan_example","status":"active","paymentId":"pay_example",
      "amountPaise":39900,"currency":"INR","paidThrough":"2027-01-19T00:00:00Z"}'
);
select public.apply_razorpay_pro_event(
    'test', 'evt_charge', 'charge', '2026-12-19T00:00:00Z',
    '{"subscriptionId":"sub_example","planId":"plan_example","status":"active","paymentId":"pay_example",
      "amountPaise":39900,"currency":"INR","paidThrough":"2027-01-19T00:00:00Z"}'
);
select is((select count(*) from public.pro_payments), 1::bigint, 'A replay leaves only one captured charge');
select is((select count(*) from public.pro_billing_events), 1::bigint, 'A replay leaves only one receipt');

select public.apply_razorpay_pro_event(
    'test', 'evt_cancelled', 'subscription', '2026-12-21T00:00:00Z',
    '{"subscriptionId":"sub_example","planId":"plan_example","status":"cancelled"}'
);
select public.apply_razorpay_pro_event(
    'test', 'evt_late_activation', 'subscription', '2026-12-20T00:00:00Z',
    '{"subscriptionId":"sub_example","planId":"plan_example","status":"active"}'
);

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000064';

select is((select status from public.pro_subscriptions), 'cancelled', 'Late activation cannot reopen a cancelled subscription');
select is(public.read_pro_paid_through('test'), '2027-01-19T00:00:00Z'::timestamptz, 'Cancellation preserves the paid period');
select is(public.read_pro_paid_through('live'), null::timestamptz, 'Test payments never grant live access');

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000065';
select is((select count(*) from public.pro_subscriptions), 0::bigint, 'Another account cannot read the checkout');
select is(public.read_pro_paid_through('test'), null::timestamptz, 'Another account cannot claim paid access');

reset role;
set local role service_role;
select public.apply_razorpay_pro_event(
    'test', 'evt_refund', 'refund', '2026-12-22T00:00:00Z',
    '{"adjustmentId":"rfnd_example","paymentId":"pay_example","refundPaise":39900}'
);
reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000064';
select is(public.read_pro_paid_through('test'), null::timestamptz, 'A full refund removes the paid period');

reset role;
select * from finish();
rollback;
