-- Defense in depth for account state and oversized checkout snapshots.

alter table public.orders drop constraint if exists orders_billing_snapshot_lengths;
alter table public.orders add constraint orders_billing_snapshot_lengths check (
  char_length(coalesce(billing_email_snapshot,'')) <= 254
  and char_length(coalesce(billing_name_snapshot,'')) <= 120
  and char_length(coalesce(idempotency_key,'')) <= 128
) not valid;
alter table public.orders validate constraint orders_billing_snapshot_lengths;

create or replace function private.enforce_active_order_customer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.user_account_status s where s.user_id=new.user_id and s.state='active') then
    raise exception 'ACCOUNT_NOT_ACTIVE';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_require_active_customer on public.orders;
create trigger orders_require_active_customer before insert on public.orders
for each row execute function private.enforce_active_order_customer();
