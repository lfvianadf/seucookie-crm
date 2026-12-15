-- Mesmo cardápio publicado na vitrine. O sabor de 50 g só existe na composição da caixa.
insert into public.produtos(codigo_natal, nome, preco, capitulo)
select codigo, nome, preco, 'Natal' from (values
  ('natal-cookietone-P-0', 'Cookietone P · Ninho com Nutella', 29.90),
  ('natal-cookietone-P-1', 'Cookietone P · Kinder', 29.90),
  ('natal-cookietone-G-0', 'Cookietone G · Ninho com Nutella', 59.90),
  ('natal-cookietone-G-1', 'Cookietone G · Kinder', 59.90),
  ('natal-cartao-0', 'Cartão natalino · Nutella', 9.90),
  ('natal-cartao-1', 'Cartão natalino · Kinder', 9.90),
  ('natal-cartao-2', 'Cartão natalino · Red Galak', 9.90),
  ('natal-pote', 'Pote natalino', 59.90),
  ('natal-cookie-0', 'Nutella (50 g)', 0),
  ('natal-cookie-1', 'Kinder (50 g)', 0),
  ('natal-cookie-2', 'Red Galak (50 g)', 0)
) opcoes(codigo, nome, preco);

insert into public.produtos(codigo_natal, nome, preco, capitulo, tipo_produto, qtd_cookies_box)
values ('natal-caixa', 'Caixa natalina', 39.90, 'Natal', 'box', 6);
insert into public.produto_box_itens(box_id, cookie_id)
select caixa.id, sabor.id from public.produtos caixa cross join public.produtos sabor
where caixa.codigo_natal = 'natal-caixa' and sabor.codigo_natal like 'natal-cookie-%';
