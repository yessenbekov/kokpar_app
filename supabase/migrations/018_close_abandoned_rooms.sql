-- Closes rooms whose owner is gone.
--
-- Normally the owner's device deletes the room as they leave. When it cannot (dead battery, lost
-- connection), nothing did, and the room stayed. The owner's device now renews updated_at every
-- minute, and any player's device can ask to sweep out the rooms that stopped being renewed.
-- Five minutes, because a phone pauses the page while its owner sends the link in a messenger.
-- The time is compared here, so a wrong clock on a phone cannot close a live room.

create or replace function public.close_abandoned_rooms()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.online_rooms
  where (status = 'lobby' and updated_at < now() - interval '5 minutes')
     or (status <> 'lobby' and updated_at < now() - interval '1 hour');
$$;

revoke all on function public.close_abandoned_rooms() from public, anon;
grant execute on function public.close_abandoned_rooms() to authenticated;
