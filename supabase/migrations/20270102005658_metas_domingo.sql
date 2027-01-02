alter table public.okrs drop constraint okrs_inicio_periodo;

-- Mantém cada meta na semana que contém a segunda-feira original.
update public.okrs set competencia = competencia - 1
where semanal and extract(dow from competencia) = 1;

alter table public.okrs add constraint okrs_inicio_periodo check (
  (semanal and not anual and extract(dow from competencia) = 0)
  or (not semanal and extract(day from competencia) = 1)
);
