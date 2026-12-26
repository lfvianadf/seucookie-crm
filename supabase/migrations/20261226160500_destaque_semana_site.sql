-- Uma escolha para a loja inteira. NULL mantém o rodízio das segundas-feiras.
create table public.destaque_site (
  id boolean primary key default true check (id),
  produto_id uuid references public.produtos(id) on delete set null
);
insert into public.destaque_site default values;

alter table public.destaque_site enable row level security;
revoke all on public.destaque_site from public, anon, authenticated;
grant select (produto_id) on public.destaque_site to anon;
grant select, update (produto_id) on public.destaque_site to authenticated;

-- A loja só recebe referências a sabores que pode mostrar. O CRM mantém a
-- escolha durante uma falta de estoque e pode removê-la a qualquer momento.
create policy destaque_vitrine on public.destaque_site for select to anon
  using (produto_id is null or exists (
    select 1 from public.produtos p
    where p.id = produto_id and p.tipo_produto = 'cookie' and p.codigo_natal is null
      and p.disponivel and p.canal in ('varejo', 'ambos') and p.preco > 0 and p.qtd_estoque > 0
  ));

create policy destaque_equipe on public.destaque_site for all to authenticated
  using (exists (select 1 from public.chat_equipe where usuario_id = (select auth.uid())))
  with check (
    exists (select 1 from public.chat_equipe where usuario_id = (select auth.uid()))
    and (produto_id is null or exists (
      select 1 from public.produtos p
      where p.id = produto_id and p.tipo_produto = 'cookie' and p.codigo_natal is null
        and p.disponivel and p.canal in ('varejo', 'ambos') and p.preco > 0 and p.qtd_estoque > 0
    ))
  );
