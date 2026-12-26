import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("apenas a equipe fixa um cookie vendável e pode voltar ao rodízio", async () => {
  const db = new PGlite();
  const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const ler = async () => (await db.query("select produto_id from destaque_site")).rows[0]?.produto_id;
  const fixar = async valor => (await db.query("update destaque_site set produto_id = $1 where id returning produto_id", [valor])).rows;
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select current_setting('app.usuario')::uuid $$;
      grant usage on schema auth to authenticated;
      create table chat_equipe (usuario_id uuid primary key);
      insert into chat_equipe values ('${id(100)}');
      grant select on chat_equipe to authenticated;
      create table produtos (id uuid primary key, tipo_produto text, codigo_natal text, disponivel boolean,
        canal text, preco numeric, qtd_estoque integer);
      grant select on produtos to authenticated, anon;
      insert into produtos values
        ('${id(1)}','cookie',null,true,'varejo',10,1),
        ('${id(2)}','cookie',null,true,'ambos',10,1),
        ('${id(3)}','cookie',null,true,'encomenda',10,1),
        ('${id(4)}','box',null,true,'varejo',10,1),
        ('${id(5)}','cookie','natal',true,'varejo',10,1),
        ('${id(6)}','cookie',null,false,'varejo',10,1),
        ('${id(7)}','cookie',null,true,'varejo',10,0),
        ('${id(8)}','cookie',null,true,'varejo',0,1);
    `);
    await db.exec(await readFile("supabase/migrations/20261226160500_destaque_semana_site.sql", "utf8"));
    await db.exec("set role anon");
    assert.equal(await ler(), null);
    await assert.rejects(fixar(id(1)), { code: "42501" });
    await db.exec(`set role authenticated; set app.usuario = '${id(99)}'`);
    assert.equal(await ler(), undefined);
    assert.deepEqual(await fixar(id(1)), []);
    await db.exec(`set app.usuario = '${id(100)}'`);
    await fixar(id(1));
    for (const n of [3, 4, 5, 6, 7, 8, 9]) await assert.rejects(fixar(id(n)), { code: "42501" });
    await assert.rejects(db.exec("delete from destaque_site"), { code: "42501" });
    assert.equal(await ler(), id(1));
    await fixar(id(2));
    await db.exec("set role anon");
    assert.equal(await ler(), id(2));
    await db.exec(`reset role; update produtos set qtd_estoque = 0 where id = '${id(2)}'; set role anon`);
    assert.equal(await ler(), undefined);
    await db.exec(`reset role; update produtos set qtd_estoque = 1 where id = '${id(2)}'; set role anon`);
    assert.equal(await ler(), id(2));
    await db.exec("set role authenticated");
    await fixar(null);
    assert.equal(await ler(), null);
    await fixar(id(1));
    await db.exec(`reset role; delete from produtos where id = '${id(1)}'; set role anon`);
    assert.equal(await ler(), null);
  } finally {
    await db.close();
  }
});
