-- Para instalações que já têm a tabela criada por pedidos.sql.
begin;
alter table public.pedidos_natal
  drop constraint pedidos_natal_total_centavos_check,
  add constraint pedidos_natal_total_centavos_check check (total_centavos >= 9900);
commit;
