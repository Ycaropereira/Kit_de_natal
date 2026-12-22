-- Executar uma vez no SQL Editor do projeto Supabase da loja.
begin;
create table public.pedidos_natal (
  id text primary key check (id ~ '^natal-[0-9a-f]{32}$'),
  criado_em timestamptz not null default now(),
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  total_centavos integer not null check (total_centavos >= 14900),
  pix_id text unique,
  status text not null default 'pending' check (status in ('pending','paid','expired','cancelled')),
  pago_em timestamptz,
  constraint pagamento_valido check (
    (status = 'paid' and pago_em is not null and pix_id is not null)
    or (status <> 'paid' and pago_em is null)
  )
);
alter table public.pedidos_natal enable row level security;
revoke all on public.pedidos_natal from public, anon, authenticated, service_role;
grant select, insert on public.pedidos_natal to service_role;
grant update (pix_id, status, pago_em) on public.pedidos_natal to service_role;
create index pedidos_natal_situacao on public.pedidos_natal (status, criado_em desc);
commit;
