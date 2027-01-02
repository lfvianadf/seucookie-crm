import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("janeiro e ano independentes, edição atômica e progresso preservado", async () => {
  const db = new PGlite();
  const migration = async name => db.exec(await readFile("supabase/migrations/" + name, "utf8"));
  const scalar = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
  try {
    await db.exec(`create role authenticated; create role anon; create schema auth;
      create function auth.role() returns text language sql as $$select 'authenticated'::text$$;`);
    await migration("2026-08-05_financeiro_okrs.sql");
    await db.exec("insert into okrs(objetivo, competencia) values('Legada', '2026-01-01')");
    await migration("20261226010638_metas_anuais.sql");
    await migration("20261226022601_metas_semanais.sql");
    await migration("20270102005131_metas_encomendas.sql");
    assert.equal(await scalar("select semanal from okrs"), false);
    assert.equal(await scalar("select has_function_privilege('anon', 'salvar_meta_crm(uuid,text,date,boolean,jsonb,boolean)', 'execute')"), false);
    assert.equal(await scalar("select anual from okrs"), false);
    assert.equal(await scalar("select has_function_privilege('anon', 'salvar_meta_crm(uuid,text,date,boolean,jsonb)', 'execute')"), false);
    await db.exec("grant select, insert, update, delete on okrs, okr_resultados to authenticated; set role authenticated");
    const save = (id, data, anual, results) => scalar("select salvar_meta_crm($1,'Meta',$2,$3,$4)", [id, data, anual, JSON.stringify(results)]);
    const venda = { metrica: "vendas", alvo: 5000, descricao: "Vendas" };
    const manual = { metrica: "manual", alvo: 10, descricao: "Feiras" };
    const meta = await save(null, "2026-01-01", true, [venda, manual]);
    assert.equal(await scalar("select count(*)::int from okrs where anual"), 1);
    const id = await scalar("update okr_resultados set progresso_manual=2 where metrica='manual' returning id");
    await assert.rejects(save(null, "2026-02-01", true, [venda]));
    await assert.rejects(save(null, "2026-05-01", false, [{ ...manual, id }]));
    await assert.rejects(save(meta, "2026-05-01", false, [venda, { ...manual, alvo: -1 }]));
    assert.equal(await scalar("select count(*)::int from okrs"), 2);
    assert.equal(await scalar("select count(*)::int from okr_resultados"), 2);
    assert.equal(await scalar("select anual from okrs where id=$1", [meta]), true);
    await save(meta, "2027-02-01", false, [{ ...manual, id }]);
    await save(meta, null, null, [{ ...manual, id }]);
    assert.equal(await scalar("select competencia::text from okrs where id=$1 and not anual", [meta]), "2027-02-01");
    assert.equal(Number(await scalar("select progresso_manual from okr_resultados where id=$1", [id])), 2);
    assert.equal(await scalar("select count(*)::int from okr_resultados"), 1);
    const semana = (id, data, results) => scalar("select salvar_meta_crm($1,'Semana',$2,false,$3,true)", [id, data, JSON.stringify(results)]);
    await assert.rejects(semana(null, "2027-02-02", [venda]));
    await assert.rejects(save(null, "2027-02-08", false, [venda]));
    await assert.rejects(db.exec("insert into okrs(objetivo,competencia,anual,semanal) values('Ambígua','2029-01-01',true,true)"));
    await semana(null, "2027-02-01", [venda]);
    assert.equal(await scalar("select count(*)::int from okrs where competencia='2027-02-01'"), 2);
    assert.equal(await scalar("select count(*)::int from okrs where semanal"), 1);
    await semana(meta, "2026-12-28", [{ ...manual, id }]);
    await db.exec("reset role");
    await migration("20270102005658_metas_domingo.sql");
    await db.exec("set role authenticated");
    await save(meta, null, null, [{ ...manual, id }]);
    assert.equal(await scalar("select competencia::text from okrs where id=$1 and semanal", [meta]), "2026-12-27");
    assert.equal(await scalar("select competencia::text from okrs where not semanal"), "2026-01-01");
    await assert.rejects(semana(null, "2027-02-01", [venda]), /okrs_inicio_periodo/);
    await assert.rejects(semana(null, "2027-02-06", [venda]), /okrs_inicio_periodo/);
    assert.equal(Number(await scalar("select progresso_manual from okr_resultados where id=$1", [id])), 2);
    await save(meta, "2027-01-01", true, [{ ...manual, id }]);
    assert.equal(await scalar("select semanal from okrs where id=$1", [meta]), false);
    const encomendas = { metrica: "encomendas", alvo: 3, descricao: "Encomendas" };
    const cookies = { metrica: "cookies_encomenda", alvo: 50, descricao: "Cookies de encomenda" };
    await semana(meta, "2027-01-31", [encomendas, cookies]);
    for (const indicador of [encomendas, cookies]) {
      await assert.rejects(save(meta, null, null, [{ ...indicador, alvo: 1.5 }]), /okr_encomendas_alvo_inteiro/);
    }
    assert.equal(await scalar("select count(*)::int from okr_resultados where okr_id=$1", [meta]), 2);
    const pedido = { metrica: "pedidos", alvo: 30, descricao: "Pedidos de varejo" };
    await semana(meta, "2027-01-03", [pedido]);
    const antigo = await save(null, "2027-01-01", false, [cookies]);
    await db.exec("reset role");
    await migration("20270102010354_metas_cookies_por_canal.sql");
    await db.exec("set role authenticated");
    assert.equal(await scalar("select objetivo from okrs where id=$1 and semanal and competencia='2027-01-03'", [meta]), "Semana");
    assert.equal(await scalar("select descricao from okr_resultados where okr_id=$1 and metrica='pedidos' and alvo=30", [meta]), "Pedidos");
    assert.equal(await scalar("select descricao from okr_resultados where okr_id=$1 and metrica='encomendas' and alvo=50", [antigo]), "Encomendas");
    await assert.rejects(save(antigo, null, null, [cookies]), /okr_canal_unico/);
    await assert.rejects(save(antigo, null, null, [{ ...encomendas, alvo: 1.5 }]), /okr_cookies_alvo_inteiro/);
    await semana(meta, "2027-01-03", [pedido, encomendas]);
  } finally {
    await db.close();
  }
});
