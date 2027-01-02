-- Preserva objetivos personalizados, períodos, alvos e IDs das metas já cadastradas.
update public.okrs o
set objetivo = case o.objetivo when 'Pedidos de varejo' then 'Pedidos' else 'Encomendas' end
where exists (
  select 1 from public.okr_resultados r where r.okr_id = o.id and (
    (r.metrica = 'pedidos' and o.objetivo = 'Pedidos de varejo') or
    (r.metrica = 'cookies_encomenda' and o.objetivo = 'Cookies de encomenda')
  )
);

update public.okr_resultados set descricao = 'Pedidos'
where metrica = 'pedidos' and descricao = 'Pedidos de varejo';

update public.okr_resultados
set metrica = 'encomendas',
    descricao = case when descricao = 'Cookies de encomenda' then 'Encomendas' else descricao end
where metrica = 'cookies_encomenda';

alter table public.okr_resultados
  drop constraint okr_encomendas_alvo_inteiro,
  add constraint okr_canal_unico check (metrica <> 'cookies_encomenda'),
  add constraint okr_cookies_alvo_inteiro check (
    metrica not in ('pedidos', 'encomendas') or alvo = trunc(alvo)
  );
