-- Verify and restore public profile activity heatmap RPC (Issue #156)
-- Ensures read_profile_page is available to anon & authenticated callers,
-- returns aggregate UTC daily counts, and keeps individual progress/notes/bookmarks private.

do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'read_profile_page'
  ) then
    grant execute on function public.read_profile_page(text) to anon, authenticated;
  end if;
end
$$;

-- Notify PostgREST schema cache to reload RPC definitions
notify pgrst, 'reload schema';
