-- Um único Pix real, sem pedido, comprador ou expedição. Só o administrador
-- pode reservar a referência de verificação. A API não recebe INSERT nem DELETE.
create table public.verificacao_pix_natal (
  id text primary key check (id ~ '^conf-[0-9a-f]{32}$'),
  criado_em timestamptz not null default now(),
  autorizar_ate timestamptz not null default (now() + interval '1 hour'),
  total_centavos integer not null default 100 check (total_centavos = 100),
  pix_id text unique,
  status text not null default 'pending' check (status in ('pending','paid','expired','cancelled')),
  pago_em timestamptz,
  webhook_em timestamptz,
  liquido_centavos integer,
  taxa_centavos integer,
  check ((status = 'paid' and pago_em is not null and pix_id is not null)
      or (status <> 'paid' and pago_em is null and webhook_em is null)),
  check (autorizar_ate > criado_em and autorizar_ate <= criado_em + interval '1 hour')
);
create unique index verificacao_pix_unica on public.verificacao_pix_natal ((true));
alter table public.verificacao_pix_natal enable row level security;
revoke all on public.verificacao_pix_natal from public, anon, authenticated, service_role;
grant select on public.verificacao_pix_natal to service_role;
grant update (pix_id, status, pago_em, webhook_em, liquido_centavos, taxa_centavos)
  on public.verificacao_pix_natal to service_role;
