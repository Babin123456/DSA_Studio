-- Records which share link a sheet was copied from, so each owner gets one copy per link.
-- The unique constraint includes owner_id so one account cannot block another account's copy.
alter table public.sheets
    add column copied_from_hash text
        constraint sheets_copied_from_hash_format_check
        check (copied_from_hash ~ '^[a-f0-9]{64}$'),
    add constraint sheets_owner_copied_from_key unique (owner_id, copied_from_hash);
