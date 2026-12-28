# Finalizações no pedido

## Antes da virada

O CRM controla o saldo do cookie por produto. Não há vínculo entre a unidade vendida e a fornada. Por isso, o corte depende de conferência física. **Não aplique a primeira migração com saldo antigo nos produtos afetados.** Ela interrompe a operação se encontrar esse saldo.

1. Confira se a equipe do CRM está em `chat_equipe`. Confira também os vínculos entre receitas e cookies. A produção exige um cookie vinculado à ficha usada.
2. Consulte os usos candidatos e os saldos na mesma base em que a implantação foi autorizada.

```sql
select r.nome as ficha, r.rendimento_cookies, i.nome as ingrediente,
       i.categoria, ri.quantidade, i.unidade_base, p.nome as produto, p.qtd_estoque
from public.receita_insumos ri
join public.insumos i on i.id = ri.insumo_id
join public.receitas r on r.id = ri.receita_id
left join public.produtos p on p.receita_id = r.id
where i.categoria = 'topping' or i.nome = 'Nutella'
order by r.nome, p.nome;
```

3. Revise a classificação com a cozinha. A categoria `topping` sugere finalização para novos usos e define a etapa inicial de Kinder Bueno e Ovomaltine Rocks. O creme do recheio permanece na produção. A exceção é o uso de Nutella de 220 g na ficha **Nutella (Cobertura)** de 11 cookies. A Nutella de 165 g da encomenda continua como recheio. Se houver divergência, inclusive quantidades repartidas entre as etapas, resolva a classificação antes de liberar vendas e produção. O cadastro permite duas linhas para o mesmo insumo, uma por etapa.
4. A ficha Kinder mantém **105 g por 11 cookies**. A referência física é ¼ de pacote por cookie, ou 2,75 pacotes para 11. Confira o peso líquido do pacote utilizado antes de converter essa referência para gramas. A sugestão usa a unidade da ficha. Não arredonde pacotes inteiros nem altere o estoque para ajustar a referência.
5. Escoe o saldo anterior pelo fluxo normal, confira encomendas, cancelamentos e devoluções em aberto e separe fisicamente os cookies já finalizados. Não zere saldos artificialmente. Para antecipar o corte seria necessário distinguir os lotes de cookies antigos e novos. Este fluxo requer saldo antigo esgotado nos SKUs afetados. Faça a mesma conferência antes de trocar uma etapa ou o vínculo de uma receita no futuro.

## Implantação coordenada

Em janela sem escritas, inclusive do site, Chat e MCP, guarde uma cópia para recuperação e confirme que a base já tem `20261227161746_confirmar_embalagens_margem.sql`. Aplique **juntas, na mesma transação**, nesta ordem, e registre as versões no controle de migrações do ambiente.

1. [Etapas da receita e produção](supabase/migrations/20261228164522_etapas_receita_producao.sql)
2. [Finalizações do pedido](supabase/migrations/20261228164547_finalizacoes_pedido.sql)

Em caso de erro, reverta a transação inteira. Depois do commit, atualize o cache de esquema do PostgREST, publique a versão correspondente do CRM e recarregue as sessões antes de reabrir os canais. Valide a leitura das fichas e dos pedidos antigos. Em homologação, confira uma venda com troca de cobertura e uma encomenda sem finalização. Se precisar reverter após novas vendas ou fornadas, pause as escritas e reconcilie os movimentos registrados antes de restaurar. Uma versão antiga do CRM não reconhece o custo separado.

## Operação e auditoria

- A ficha estima custos pela média por kg, litro ou unidade. O acréscimo de 10% só aparece na precificação. Cada produção nova guarda a quantidade e o preço das retiradas FIFO da base. Não se recalculam fornadas antigas, que ficam disponíveis para consulta.
- A venda congela a base pela ficha no momento da inclusão do produto e as quantidades sugeridas por cookie. Em caixas, os sabores já têm quantidades totais. Pedidos com custo antigo (`sugestoes_finalizacao is null`) não permitem nova baixa. O banco bloqueia a inclusão de itens e o aumento de quantidades nesses pedidos. Registre unidades adicionais em um pedido novo.
- Em **Finalizações**, confira o ingrediente e a quantidade efetivamente aplicada. Marque **Sem finalização** quando não usou nada. Isso também vale para repasse. Antes do acerto, confirme as finalizações e as embalagens. Sem confirmação, a margem segue pendente. Criar, selecionar, entregar ou pagar não retira cobertura.
- Cada correção registra autor, revisão, estado anterior e posterior. Acréscimos usam FIFO e reduções desfazem as últimas retiradas nos lotes originais. Corrija apenas erros de registro. Uma sobra, perda ou venda cancelada não devolve ingredientes já aplicados. O fluxo atual continua a devolver cookies e a tratar embalagens separadamente. Segregue itens devolvidos de pedidos antigos ou já finalizados e confira seu destino antes de revendê-los. Não registre outra baixa para a mesma aplicação. Pedidos com consumo registrado podem ser cancelados e ficam protegidos contra exclusão.
- A margem desconta base, finalizações e embalagens confirmadas e as taxas conhecidas. Em encomendas, considera os cookies vendidos no acerto e todo o consumo confirmado. Sobras descartadas usam o custo congelado do pedido. Se ele estiver ausente, o acerto com perda é recusado. As compras já movimentaram o caixa. Nenhuma baixa de finalização gera outra despesa.
