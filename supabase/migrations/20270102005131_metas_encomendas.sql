alter type public.okr_metrica add value 'encomendas';
alter type public.okr_metrica add value 'cookies_encomenda';

alter table public.okr_resultados add constraint okr_encomendas_alvo_inteiro
  check (metrica::text not in ('encomendas', 'cookies_encomenda') or alvo = trunc(alvo));
