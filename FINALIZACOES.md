# Finalizações no pedido

## Antes da virada

O CRM controla o saldo do cookie por produto. Não há vínculo entre a unidade vendida e a fornada. O corte admite bases que já tiveram massa e recheio baixados e ainda aguardam a cobertura. **Confirme esse estado para todas as unidades do produto.** A primeira migração bloqueia saldos com finalização sem conferência explícita.

1. Confira se a equipe do CRM está em `chat_equipe`. Confira também os vínculos entre receitas e cookies. A produção exige um cookie vinculado à ficha usada.
2. Consulte os usos candidatos e os saldos na mesma base em que a implantação foi autorizada.

```sql
select r.nome as ficha, r.rendimento_cookies, i.nome as ingrediente,
       i.categoria, ri.quantidade, i.unidade_base, p.nome as produto, p.qtd_estoque,
       jsonb_build_object(p.id, jsonb_build_array(p.qtd_estoque, extract(epoch from p.updated_at))) as conferencia
from public.receita_insumos ri
join public.insumos i on i.id = ri.insumo_id
join public.receitas r on r.id = ri.receita_id
join public.produtos p on p.receita_id = r.id
where i.categoria = 'topping' or i.nome in ('Nutella', 'Doce de leite', 'Creme de Galak', 'Creme de Kinder - Caribe', 'Creme de ovomaltine')
order by r.nome, p.nome;
```

3. Compare os nomes, unidades e rendimentos com a cozinha. São 15 g de recheio por cookie nas seis fichas de 11. A migração separa os 220 g de Nutella em **Nutella (Cobertura)** e de doce de leite em **Churros** em 165 g de recheio e 55 g de finalização, mantendo o mesmo insumo. A Nutella de encomenda e os cremes de Galak, Kinder e Ovomaltine continuam com 165 g de recheio. A categoria `topping` sugere finalização, inclusive para Kinder Bueno e Ovomaltine Rocks. Confira se os nomes ainda correspondem e resolva divergências antes de liberar vendas.
4. A ficha Kinder mantém **105 g por 11 cookies**. A referência física é ¼ de pacote por cookie, ou 2,75 pacotes para 11. Confira o peso líquido do pacote utilizado antes de converter essa referência para gramas. A sugestão usa a unidade da ficha. Não arredonde pacotes inteiros nem altere o estoque para ajustar a referência.
5. Confira encomendas, cancelamentos e devoluções em aberto e separe fisicamente os cookies já finalizados. Se a cobertura de alguma unidade já foi baixada ou há dúvida, escoe ou reconcilie esse saldo pelo fluxo normal antes do corte. Não zere saldos artificialmente. Faça a mesma conferência antes de trocar uma etapa ou o vínculo de uma receita no futuro.

Na contagem de 28/12, os 7 de Nutella tinham os 105 g internos já descontados e o top pendente. Para os 7 juntos, a sugestão é de 35 g. Os 6 Red Galak não têm linha de finalização. Esses números servem de referência para a conferência. A implantação exige consultar o saldo vigente e não lança movimentos retroativos.

## Implantação coordenada

Em janela sem escritas, inclusive do site, Chat e MCP, guarde uma cópia para recuperação e confirme que a base já tem `20261227161746_confirmar_embalagens_margem.sql`. Inicie uma transação. Quando houver bases conferidas, informe apenas os produtos com finalização e saldo positivo. Use o JSON da coluna `conferencia` acima, juntando as chaves em um único objeto se houver mais de um produto. Omita o comando se não houver saldo afetado.

```sql
-- Exemplo ilustrativo. Substitua todo o JSON pelo resultado conferido.
set local seucookie.bases_conferidas = '{"id-do-produto":[7,1234567890.123456]}';
```

A migração compara os IDs, quantidades e horários de atualização sob bloqueio. Se um produto mudar, refaça a conferência. Aplique as duas migrações **na mesma transação da conferência**, nesta ordem, e registre as versões no controle de migrações do ambiente.

1. [Etapas da receita e produção](supabase/migrations/20261228164522_etapas_receita_producao.sql)
2. [Finalizações do pedido](supabase/migrations/20261228164547_finalizacoes_pedido.sql)

Em caso de erro, reverta a transação inteira. Depois do commit, atualize o cache de esquema do PostgREST, publique a versão correspondente do CRM e recarregue as sessões antes de reabrir os canais. Valide a leitura das fichas e dos pedidos antigos. Em homologação, confira uma venda com troca de cobertura e uma encomenda sem finalização. Se precisar reverter após novas vendas ou fornadas, pause as escritas e reconcilie os movimentos registrados antes de restaurar. Uma versão antiga do CRM não reconhece o custo separado.

## Operação e auditoria

- A ficha estima custos pela média por kg, litro ou unidade. O acréscimo de 10% só aparece na precificação. Cada produção nova guarda a quantidade e o preço das retiradas FIFO da base. Não se recalculam fornadas antigas, que ficam disponíveis para consulta.
- A venda congela a base pela ficha no momento da inclusão do produto e as quantidades sugeridas por cookie. Em caixas, os sabores já têm quantidades totais. Pedidos com custo antigo (`sugestoes_finalizacao is null`) não permitem nova baixa. O banco bloqueia a inclusão de itens e o aumento de quantidades nesses pedidos. Registre unidades adicionais em um pedido novo.
- Em **Finalizações**, toque em **Confirmar** se usou o padrão da receita. Use **Ajustar** para mudar o total, trocar um ingrediente ou marcar **Sem finalização**. Em pedidos sem sugestão, escolha **Adicionar** ou **Confirmar sem finalização**. A equipe também pode [confirmar via MCP](MCP.md#finalizações-no-pedido). Antes do acerto, confirme as finalizações e as embalagens. Sem confirmação, a margem segue pendente. Criar, selecionar, entregar ou pagar não retira cobertura.
- Cada correção registra autor, revisão, estado anterior e posterior. Acréscimos usam FIFO e reduções desfazem as últimas retiradas nos lotes originais. Corrija apenas erros de registro. Uma sobra, perda ou venda cancelada não devolve ingredientes já aplicados. O fluxo atual continua a devolver cookies e a tratar embalagens separadamente. Segregue itens devolvidos de pedidos antigos ou já finalizados e confira seu destino antes de revendê-los. Não registre outra baixa para a mesma aplicação. Pedidos com consumo registrado podem ser cancelados e ficam protegidos contra exclusão.
- A margem desconta base, finalizações e embalagens confirmadas e as taxas conhecidas. Em encomendas, considera os cookies vendidos no acerto e todo o consumo confirmado. Sobras descartadas usam o custo congelado do pedido. Se ele estiver ausente, o acerto com perda é recusado. As compras já movimentaram o caixa. Nenhuma baixa de finalização gera outra despesa.
