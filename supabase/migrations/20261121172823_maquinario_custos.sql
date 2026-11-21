alter table public.custos_mensais
  add column unidades_maquinario integer
  check (unidades_maquinario is null or
    (unidades_maquinario > 0 and tipo in ('unica', 'parcelado') and valor > 0));
