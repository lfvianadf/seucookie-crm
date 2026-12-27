-- Ao esgotar o insumo, a receita conserva a média anterior à baixa.
-- A reposição usa só os lotes com saldo, mesmo que a nova entrada seja gratuita.
create or replace function public.sincronizar_insumo_por_lotes(p_insumo_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.insumos i
  set estoque_atual = lotes.saldo,
      custo_medio_por_unidade = case
        when lotes.saldo = 0 then i.custo_medio_por_unidade
        else public.custo_medio_insumo(i.id) * case when i.unidade_base = 'un' then 1 else 1000 end
      end
  from (
    select coalesce(sum(quantidade_restante), 0) as saldo
    from public.insumo_lotes where insumo_id = p_insumo_id
  ) lotes
  where i.id = p_insumo_id;
$$;

-- Sem a média anterior, só há um valor inequívoco se todas as compras
-- tiveram o mesmo preço. Ajustes de inventário não são compras.
with precos as (
  select insumo_id, min(preco_unitario) as preco
  from public.insumo_lotes
  where ajuste_id is null
  group by insumo_id
  having min(preco_unitario) = max(preco_unitario)
)
update public.insumos i
set custo_medio_por_unidade = p.preco * case when i.unidade_base = 'un' then 1 else 1000 end
from precos p
where p.insumo_id = i.id and p.preco > 0
  and i.estoque_atual = 0 and i.custo_medio_por_unidade = 0
  and exists (select 1 from public.receita_insumos ri where ri.insumo_id = i.id);
