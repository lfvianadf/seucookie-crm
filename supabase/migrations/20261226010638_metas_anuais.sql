-- O dia 1 de janeiro também pode representar uma meta mensal.
alter table public.okrs add column anual boolean not null default false,
  add constraint okrs_inicio_anual check (not anual or extract(doy from competencia) = 1);

-- Grava a meta e seus indicadores na mesma transação. IDs mantidos conservam
-- o progresso manual, mesmo ao trocar o período.
create function public.salvar_meta_crm(
  p_id uuid, p_objetivo text, p_competencia date, p_anual boolean, p_resultados jsonb
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  meta uuid;
  resultado record;
  mantidos uuid[] := '{}';
  salvo uuid;
begin
  if nullif(trim(p_objetivo), '') is null or p_resultados is null
    or jsonb_typeof(p_resultados) <> 'array' or jsonb_array_length(p_resultados) not between 1 and 100
    or extract(day from p_competencia) <> 1 then
    raise exception 'Confira o nome, o período e os indicadores da meta.';
  end if;
  if p_id is null then
    insert into okrs(objetivo, competencia, anual)
      values(trim(p_objetivo), p_competencia, p_anual) returning id into meta;
  else
    update okrs set objetivo = trim(p_objetivo),
      competencia = coalesce(p_competencia, competencia), anual = coalesce(p_anual, anual)
      where id = p_id returning id into strict meta;
  end if;

  for resultado in select * from jsonb_to_recordset(p_resultados)
    as r(id uuid, descricao text, metrica okr_metrica, alvo numeric)
  loop
    if nullif(trim(resultado.descricao), '') is null
      or resultado.alvo not between 0.01 and 9999999999.99
      or round(resultado.alvo, 2) <> resultado.alvo
      or (resultado.metrica in ('cookies','pedidos') and trunc(resultado.alvo) <> resultado.alvo)
      or resultado.id = any(mantidos) then
      raise exception 'Indicador inválido ou repetido.';
    end if;
    if resultado.id is null then
      insert into okr_resultados(okr_id, descricao, metrica, alvo)
        values(meta, trim(resultado.descricao), resultado.metrica, resultado.alvo)
        returning id into salvo;
    else
      update okr_resultados set descricao = trim(resultado.descricao),
        metrica = resultado.metrica, alvo = resultado.alvo
        where okr_id = meta and id = resultado.id returning id into strict salvo;
    end if;
    mantidos := array_append(mantidos, salvo);
  end loop;
  delete from okr_resultados where okr_id = meta and not (id = any(mantidos));
  return meta;
end;
$$;

revoke all on function public.salvar_meta_crm(uuid,text,date,boolean,jsonb) from public, anon;
grant execute on function public.salvar_meta_crm(uuid,text,date,boolean,jsonb) to authenticated;
