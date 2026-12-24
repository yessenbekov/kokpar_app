-- Player market fixes. Safe to run more than once.
--
-- 1. The seller's money. The game keeps the coin count on the device and saves it whole, so coins added to a
--    seller who was playing were overwritten by the old number. The money now waits in market_payouts until
--    the seller's game collects it with claim_market_payouts().
-- 2. The coat of a horse is kept when it is sold or taken off sale.
-- 3. Taking an offer back at the moment somebody buys it can no longer give the horse to both.

alter table public.marketplace_listings
  add column if not exists horse_coat_id text;

create table if not exists public.market_payouts (
  listing_id uuid primary key references public.marketplace_listings(id) on delete cascade,
  seller_id  uuid not null references auth.users(id) on delete cascade,
  amount     integer not null check (amount >= 1),
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);

create index if not exists market_payouts_waiting_idx
  on public.market_payouts(seller_id) where claimed_at is null;

-- No policies: the table is only reached through the functions below
alter table public.market_payouts enable row level security;

create or replace function public.create_listing(
  p_item_type text,
  p_item_id   text,
  p_slot_key  text,
  p_horse_id  text,
  p_price     integer
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid         uuid := auth.uid();
  v_seller_name text;
  v_horse       record;
  v_lid         uuid;
begin
  if v_uid is null then raise exception 'Auth required'; end if;
  if p_price is null or p_price < 1 then raise exception 'Price must be >= 1'; end if;

  select rider_name into v_seller_name from player_profiles where user_id = v_uid;

  if p_item_type = 'horse' then
    select * into v_horse from owned_horses where user_id = v_uid and id = p_horse_id for update;
    if not found then raise exception 'Horse not found'; end if;
    if (select count(*) from owned_horses where user_id = v_uid) <= 1 then
      raise exception 'Cannot sell your last horse';
    end if;
    delete from owned_horses where user_id = v_uid and id = p_horse_id;

    insert into marketplace_listings
      (seller_id, seller_name, item_type, horse_type_id, horse_name, horse_coat_id, horse_level, horse_xp, horse_record, price)
    values
      (v_uid, coalesce(v_seller_name,'Шабандоз'), 'horse',
       v_horse.type_id, v_horse.name, v_horse.coat_id, v_horse.level, v_horse.xp, v_horse.record, p_price)
    returning id into v_lid;

  elsif p_item_type = 'equipment' then
    -- item must be equipped on one of seller's horses
    if not exists (
      select 1 from owned_horses
      where user_id = v_uid and equipment->>p_slot_key = p_item_id
    ) then
      raise exception 'Equipment not found';
    end if;
    -- Remove from horse equipment
    update owned_horses
    set equipment = equipment - p_slot_key
    where user_id = v_uid and equipment->>p_slot_key = p_item_id;

    insert into marketplace_listings
      (seller_id, seller_name, item_type, item_id, slot_key, price)
    values
      (v_uid, coalesce(v_seller_name,'Шабандоз'), 'equipment', p_item_id, p_slot_key, p_price)
    returning id into v_lid;

  else
    raise exception 'Invalid item_type';
  end if;

  return v_lid;
end;
$$;

create or replace function public.purchase_listing(p_listing_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_listing record;
  v_coins   integer;
  v_new_id  text;
begin
  if v_uid is null then raise exception 'Auth required'; end if;

  select * into v_listing from marketplace_listings
    where id = p_listing_id and status = 'active' for update;
  if not found then raise exception 'Listing not found or sold'; end if;
  if v_listing.seller_id = v_uid then raise exception 'Cannot buy own listing'; end if;

  select coins into v_coins from player_profiles where user_id = v_uid for update;
  if v_coins is null or v_coins < v_listing.price then raise exception 'Not enough coins'; end if;

  -- The buyer pays now, the seller's game collects the money later
  update player_profiles set coins = coins - v_listing.price where user_id = v_uid;
  insert into market_payouts (listing_id, seller_id, amount)
  values (v_listing.id, v_listing.seller_id, v_listing.price);

  update marketplace_listings set status = 'sold', updated_at = now() where id = p_listing_id;

  if v_listing.item_type = 'horse' then
    v_new_id := 'horse-' || v_listing.horse_type_id || '-' || floor(extract(epoch from now()))::text;
    insert into owned_horses (user_id, id, name, type_id, coat_id, level, xp, bond, equipment, record)
    values (v_uid, v_new_id, v_listing.horse_name, v_listing.horse_type_id, v_listing.horse_coat_id,
            coalesce(v_listing.horse_level,1), coalesce(v_listing.horse_xp,0),
            0, '{}', coalesce(v_listing.horse_record,'{}'));
  else
    -- Add item to buyer's inventory
    update player_profiles
    set inventory = inventory || jsonb_build_array(v_listing.item_id)
    where user_id = v_uid;
  end if;

  return jsonb_build_object(
    'item_type', v_listing.item_type,
    'item_id',   v_listing.item_id,
    'slot_key',  v_listing.slot_key,
    'horse_type_id', v_listing.horse_type_id,
    'horse_name', v_listing.horse_name,
    'horse_coat_id', v_listing.horse_coat_id,
    'price', v_listing.price
  );
end;
$$;

create or replace function public.cancel_listing(p_listing_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_listing record;
  v_new_id  text;
begin
  -- Locked, so that a purchase of the same offer waits for this one or the other way round
  select * into v_listing from marketplace_listings
    where id = p_listing_id and seller_id = v_uid and status = 'active' for update;
  if not found then raise exception 'Listing not found or sold'; end if;

  update marketplace_listings set status = 'cancelled', updated_at = now() where id = p_listing_id;

  if v_listing.item_type = 'horse' then
    v_new_id := 'horse-' || v_listing.horse_type_id || '-' || floor(extract(epoch from now()))::text;
    insert into owned_horses (user_id, id, name, type_id, coat_id, level, xp, bond, equipment, record)
    values (v_uid, v_new_id, v_listing.horse_name, v_listing.horse_type_id, v_listing.horse_coat_id,
            coalesce(v_listing.horse_level,1), coalesce(v_listing.horse_xp,0),
            0, '{}', coalesce(v_listing.horse_record,'{}'));
  else
    update player_profiles
    set inventory = inventory || jsonb_build_array(v_listing.item_id)
    where user_id = v_uid;
  end if;
end;
$$;

-- Hands the seller everything sold since the last call. Each sale is paid once.
create or replace function public.claim_market_payouts()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_total integer;
  v_names jsonb;
begin
  if v_uid is null then raise exception 'Auth required'; end if;

  with claimed as (
    update market_payouts set claimed_at = now()
    where seller_id = v_uid and claimed_at is null
    returning listing_id, amount
  )
  select coalesce(sum(c.amount), 0)::integer,
         coalesce(jsonb_agg(coalesce(l.horse_name, l.item_id)), '[]'::jsonb)
    into v_total, v_names
  from claimed c join marketplace_listings l on l.id = c.listing_id;

  if v_total > 0 then
    update player_profiles set coins = coins + v_total where user_id = v_uid;
  end if;

  return jsonb_build_object('total', v_total, 'names', v_names);
end;
$$;

revoke all on function public.claim_market_payouts() from public, anon;
grant execute on function public.claim_market_payouts() to authenticated;
grant execute on function public.create_listing(text,text,text,text,integer) to authenticated;
grant execute on function public.purchase_listing(uuid) to authenticated;
grant execute on function public.cancel_listing(uuid) to authenticated;
