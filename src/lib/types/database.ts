import type { Abordagem, ChatTabelas, ClienteChat, Conversa, IndicadoresAgente, Oportunidade, Pendencia } from "./chat";
import type { FormaPagamento } from "../pagamento";

export type PedidoStatus =
  | "novo"
  | "em_producao"
  | "pronto"
  | "saiu_entrega"
  | "entregue"
  | "cancelado";

export type PedidoOrigem = "site" | "manual" | "ifood" | "whatsapp";

export type PedidoTipoVenda = "varejo" | "encomenda";

export type ProdutoCanal = "varejo" | "encomenda" | "ambos";

export type UnidadeBase = "g" | "ml" | "un";

export type EtapaReceita = "producao" | "recheio" | "finalizacao";

export type SugestaoFinalizacao = {
  insumo_id: string;
  nome: string;
  unidade_base: UnidadeBase;
  quantidade: number;
};

export type CategoriaInsumo =
  | "secos"
  | "molhados"
  | "cremes"
  | "chocolates"
  | "topping"
  | "embalagens"
  | "outros"
  | "custos";

export type NotaFiscalStatus =
  | "processando"
  | "aguardando_validacao"
  | "confirmada";

export type EntregaStatus = "pendente" | "saiu" | "entregue";

export type TipoProduto = "cookie" | "box";

export type OkrMetrica = "manual" | "vendas" | "cookies" | "pedidos" | "encomendas" | "cookies_encomenda" | "lucro";

export type TipoCusto = "unica" | "recorrente" | "parcelado";

export type EncomendaDestinoSobra = "estoque" | "perda";

export type MovimentoCaixa = {
  id: number;
  criado_em: string;
  origem: "inicio" | "pedido" | "acerto" | "compra" | "custo" | "ajuste";
  referencia: string | null;
  descricao: string;
  valor: number;
  saldo: number;
};

export type CustoPago = { id: string; custo_id: string; competencia: string; valor: number };

export type ResumoCaixa = {
  saldo: number;
  revisao: number;
  abertoEm: string;
  aReceber: { pedidos: number; valor: number };
  entradas: number;
  saidas: number;
  ajustes: number;
  quantidade: number;
  movimentos: MovimentoCaixa[];
  pagamentos: CustoPago[];
};

type TotaisVisita = {
  visitantes: number;
  cliques: number;
  carrinhos: number;
  pedidos: number;
  valor: number;
};

type CanalSite = TotaisVisita & {
  origem: string;
  meio: string;
  campanha: string;
  conteudo: string;
  visitas: number;
  interacoes: number;
  compradores: number;
  cancelados: number;
};

export type MetricasSite = TotaisVisita & {
  visitas: number;
  paginas: number;
  interacoes: number;
  abandonos: number;
  ativos: number;
  checkout: number;
  compradores: number;
  cancelados: number;
  campanhas: string[];
  canais: CanalSite[];
  acoes: { alvo: string; cliques: number; visitantes: number }[];
  produtos: { nome: string; adicoes: number; visitantes: number }[];
  dias: (TotaisVisita & { dia: string })[];
  loja: { pedidos: number; entregues: number; cancelados: number; valor: number };
};

export interface Database {
  public: {
    Tables: ChatTabelas & {
      destaque_site: {
        Row: { id: boolean; produto_id: string | null };
        Insert: never;
        Update: { produto_id: string | null };
        Relationships: [{
          foreignKeyName: "destaque_site_produto_id_fkey";
          columns: ["produto_id"];
          isOneToOne: false;
          referencedRelation: "produtos";
          referencedColumns: ["id"];
        }];
      };
      produtos: {
        Row: {
          id: string;
          codigo_natal: string | null;
          nome: string;
          numero_receita: number | null;
          descricao: string | null;
          preco: number;
          disponivel: boolean;
          arquivado: boolean;
          qtd_estoque: number;
          tipo_produto: TipoProduto;
          canal: ProdutoCanal;
          qtd_cookies_box: number | null;
          acrescimo_box: number;
          capitulo: string | null;
          foto_url: string | null;
          receita_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          codigo_natal?: string | null;
          nome: string;
          numero_receita?: number | null;
          descricao?: string | null;
          preco: number;
          disponivel?: boolean;
          arquivado?: boolean;
          qtd_estoque?: number;
          tipo_produto?: TipoProduto;
          canal?: ProdutoCanal;
          qtd_cookies_box?: number | null;
          acrescimo_box?: number;
          capitulo?: string | null;
          foto_url?: string | null;
          receita_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["produtos"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "produtos_receita_id_fkey";
            columns: ["receita_id"];
            isOneToOne: false;
            referencedRelation: "receitas";
            referencedColumns: ["id"];
          },
        ];
      };
      clientes: {
        Row: {
          id: string;
          nome: string;
          telefone: string;
          endereco: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          nome: string;
          telefone: string;
          endereco?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clientes"]["Insert"]>;
        Relationships: [];
      };
      pedidos: {
        Row: {
          id: string;
          cliente_id: string;
          status: PedidoStatus;
          origem: PedidoOrigem;
          tipo_venda: PedidoTipoVenda;
          valor_total: number;
          /** o que sobra depois da taxa/comissão — só preenchido pra origem 'ifood' */
          valor_liquido_recebido: number | null;
          pagamento_recebido: boolean | null;
          forma_pagamento: FormaPagamento | null;
          desconto: number;
          link_cartao_enviado_em: string | null;
          observacoes: string | null;
          data_pedido: string;
          data_entrega_prevista: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          cliente_id: string;
          status?: PedidoStatus;
          origem?: PedidoOrigem;
          tipo_venda?: PedidoTipoVenda;
          valor_total: number;
          valor_liquido_recebido?: number | null;
          pagamento_recebido?: boolean | null;
          forma_pagamento?: FormaPagamento | null;
          desconto?: number;
          link_cartao_enviado_em?: string | null;
          observacoes?: string | null;
          data_pedido?: string;
          data_entrega_prevista?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["pedidos"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "pedidos_cliente_id_fkey";
            columns: ["cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["id"];
          },
        ];
      };
      pedido_embalagens: {
        Row: { id: number; pedido_id: string; lote_id: string; insumo_id: string; nome: string; quantidade: number; preco_unitario: number; };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "pedido_embalagens_pedido_id_fkey";
          columns: ["pedido_id"];
          isOneToOne: false;
          referencedRelation: "pedidos";
          referencedColumns: ["id"];
        }];
      };
      pedido_embalagens_historico: {
        Row: {
          pedido_id: string;
          revisao: number;
          criado_em: string;
          usuario_id: string;
          antes: Database["public"]["Tables"]["pedido_embalagens"]["Row"][];
          depois: Database["public"]["Tables"]["pedido_embalagens"]["Row"][];
        };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "pedido_embalagens_historico_pedido_id_fkey";
          columns: ["pedido_id"];
          isOneToOne: false;
          referencedRelation: "pedidos";
          referencedColumns: ["id"];
        }];
      };
      pedido_finalizacoes: {
        Row: { id: number; pedido_id: string; lote_id: string; insumo_id: string; nome: string; unidade_base: UnidadeBase; quantidade: number; preco_unitario: number; };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "pedido_finalizacoes_pedido_id_fkey";
          columns: ["pedido_id"];
          isOneToOne: false;
          referencedRelation: "pedidos";
          referencedColumns: ["id"];
        }];
      };
      pedido_finalizacoes_historico: {
        Row: {
          pedido_id: string;
          revisao: number;
          criado_em: string;
          usuario_id: string;
          antes: Database["public"]["Tables"]["pedido_finalizacoes"]["Row"][];
          depois: Database["public"]["Tables"]["pedido_finalizacoes"]["Row"][];
        };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "pedido_finalizacoes_historico_pedido_id_fkey";
          columns: ["pedido_id"];
          isOneToOne: false;
          referencedRelation: "pedidos";
          referencedColumns: ["id"];
        }];
      };
      pedido_custos_receita: {
        Row: { pedido_id: string; produto_id: string; custo_unitario: number | null; sugestoes_finalizacao: SugestaoFinalizacao[] | null };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "pedido_custos_receita_pedido_id_fkey";
          columns: ["pedido_id"];
          isOneToOne: false;
          referencedRelation: "pedidos";
          referencedColumns: ["id"];
        }];
      };
      pedido_itens: {
        Row: {
          id: string;
          pedido_id: string;
          produto_id: string;
          quantidade: number;
          preco_unitario: number;
        };
        Insert: {
          id?: string;
          pedido_id: string;
          produto_id: string;
          quantidade: number;
          preco_unitario: number;
        };
        Update: Partial<
          Database["public"]["Tables"]["pedido_itens"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey";
            columns: ["pedido_id"];
            isOneToOne: false;
            referencedRelation: "pedidos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pedido_itens_produto_id_fkey";
            columns: ["produto_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
        ];
      };
      produto_box_itens: {
        Row: {
          box_id: string;
          cookie_id: string;
        };
        Insert: {
          box_id: string;
          cookie_id: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["produto_box_itens"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "produto_box_itens_box_id_fkey";
            columns: ["box_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "produto_box_itens_cookie_id_fkey";
            columns: ["cookie_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
        ];
      };
      pedido_item_composicao: {
        Row: {
          id: string;
          pedido_item_id: string;
          cookie_produto_id: string;
          quantidade: number;
        };
        Insert: {
          id?: string;
          pedido_item_id: string;
          cookie_produto_id: string;
          quantidade: number;
        };
        Update: Partial<
          Database["public"]["Tables"]["pedido_item_composicao"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "pedido_item_composicao_pedido_item_id_fkey";
            columns: ["pedido_item_id"];
            isOneToOne: false;
            referencedRelation: "pedido_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pedido_item_composicao_cookie_produto_id_fkey";
            columns: ["cookie_produto_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
        ];
      };
      insumos: {
        Row: {
          arquivado: boolean;
          id: string;
          nome: string;
          unidade_base: UnidadeBase;
          categoria: CategoriaInsumo;
          estoque_atual: number;
          custo_medio_por_unidade: number;
          preco_atual: number;
          numero_compras: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          arquivado?: boolean;
          id?: string;
          nome: string;
          unidade_base: UnidadeBase;
          categoria?: CategoriaInsumo;
          estoque_atual?: number;
          custo_medio_por_unidade?: number;
          preco_atual?: number;
          numero_compras?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["insumos"]["Insert"]>;
        Relationships: [];
      };
      fidelidade_resgates: {
        Row: {
          id: string;
          cliente_id: string;
          cookies_usados: number;
          data: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          cliente_id: string;
          cookies_usados?: number;
          data?: string;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["fidelidade_resgates"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "fidelidade_resgates_cliente_id_fkey";
            columns: ["cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["id"];
          },
        ];
      };
      encomenda_acertos: {
        Row: {
          id: string;
          pedido_id: string;
          data: string;
          valor_recebido: number;
          observacoes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          pedido_id: string;
          data?: string;
          valor_recebido: number;
          observacoes?: string | null;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["encomenda_acertos"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "encomenda_acertos_pedido_id_fkey";
            columns: ["pedido_id"];
            isOneToOne: true;
            referencedRelation: "pedidos";
            referencedColumns: ["id"];
          },
        ];
      };
      encomenda_acerto_itens: {
        Row: {
          id: string;
          acerto_id: string;
          produto_id: string;
          qtd_entregue: number;
          qtd_sobra: number;
          destino_sobra: EncomendaDestinoSobra;
          preco_unitario: number;
          perda_id: string | null;
        };
        Insert: {
          id?: string;
          acerto_id: string;
          produto_id: string;
          qtd_entregue: number;
          qtd_sobra: number;
          destino_sobra: EncomendaDestinoSobra;
          preco_unitario: number;
          perda_id?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["encomenda_acerto_itens"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "encomenda_acerto_itens_acerto_id_fkey";
            columns: ["acerto_id"];
            isOneToOne: false;
            referencedRelation: "encomenda_acertos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "encomenda_acerto_itens_produto_id_fkey";
            columns: ["produto_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "encomenda_acerto_itens_perda_id_fkey";
            columns: ["perda_id"];
            isOneToOne: false;
            referencedRelation: "perdas";
            referencedColumns: ["id"];
          },
        ];
      };
      perdas: {
        Row: {
          id: string;
          produto_id: string;
          quantidade: number;
          custo_unitario: number;
          motivo: string | null;
          data: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          produto_id: string;
          quantidade: number;
          custo_unitario: number;
          motivo?: string | null;
          data?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["perdas"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "perdas_produto_id_fkey";
            columns: ["produto_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
        ];
      };
      caixa_movimentos: {
        Row: MovimentoCaixa & { usuario_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      caixa_custos_pagos: {
        Row: CustoPago;
        Insert: Omit<CustoPago, "id">;
        Update: never;
        Relationships: [];
      };
      custos_mensais: {
        Row: {
          id: string;
          descricao: string;
          valor: number;
          competencia: string;
          tipo: TipoCusto;
          parcelas: number | null;
          unidades_maquinario: number | null;
          /** @deprecated substituído por `tipo` */
          recorrente: boolean;
          encerrado_em: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          descricao: string;
          valor: number;
          competencia: string;
          tipo?: TipoCusto;
          parcelas?: number | null;
          unidades_maquinario?: number | null;
          recorrente?: boolean;
          encerrado_em?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["custos_mensais"]["Insert"]
        >;
        Relationships: [];
      };
      okrs: {
        Row: {
          id: string;
          objetivo: string;
          competencia: string;
          anual: boolean;
          semanal: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          objetivo: string;
          competencia: string;
          anual?: boolean;
          semanal?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["okrs"]["Insert"]>;
        Relationships: [];
      };
      okr_resultados: {
        Row: {
          id: string;
          okr_id: string;
          descricao: string;
          metrica: OkrMetrica;
          alvo: number;
          progresso_manual: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          okr_id: string;
          descricao: string;
          metrica?: OkrMetrica;
          alvo: number;
          progresso_manual?: number;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["okr_resultados"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "okr_resultados_okr_id_fkey";
            columns: ["okr_id"];
            isOneToOne: false;
            referencedRelation: "okrs";
            referencedColumns: ["id"];
          },
        ];
      };
      insumo_ajustes: {
        Row: {
          id: string;
          insumo_id: string;
          quantidade_anterior: number;
          quantidade_fisica: number;
          motivo: string;
          data: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      insumo_lotes: {
        Row: {
          ajuste_id: string | null;
          id: string;
          insumo_id: string;
          quantidade: number;
          quantidade_restante: number;
          preco_unitario: number;
          data: string;
          created_at: string;
        };
        Insert: {
          ajuste_id?: string | null;
          id?: string;
          insumo_id: string;
          quantidade: number;
          quantidade_restante: number;
          preco_unitario: number;
          data?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["insumo_lotes"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "insumo_lotes_insumo_id_fkey";
            columns: ["insumo_id"];
            isOneToOne: false;
            referencedRelation: "insumos";
            referencedColumns: ["id"];
          },
        ];
      };
      producao_consumos: {
        Row: {
          id: string;
          producao_id: string;
          lote_id: string;
          quantidade: number;
          preco_unitario: number | null;
        };
        Insert: {
          id?: string;
          producao_id: string;
          lote_id: string;
          quantidade: number;
          preco_unitario?: number | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["producao_consumos"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "producao_consumos_producao_id_fkey";
            columns: ["producao_id"];
            isOneToOne: false;
            referencedRelation: "producoes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "producao_consumos_lote_id_fkey";
            columns: ["lote_id"];
            isOneToOne: false;
            referencedRelation: "insumo_lotes";
            referencedColumns: ["id"];
          },
        ];
      };
      insumo_apelidos: {
        Row: {
          id: string;
          insumo_id: string;
          texto_nota: string;
        };
        Insert: {
          id?: string;
          insumo_id: string;
          texto_nota: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["insumo_apelidos"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "insumo_apelidos_insumo_id_fkey";
            columns: ["insumo_id"];
            isOneToOne: false;
            referencedRelation: "insumos";
            referencedColumns: ["id"];
          },
        ];
      };
      receitas: {
        Row: {
          id: string;
          nome: string;
          rendimento_cookies: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nome: string;
          rendimento_cookies: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["receitas"]["Insert"]>;
        Relationships: [];
      };
      receita_insumos: {
        Row: {
          id: string;
          receita_id: string;
          insumo_id: string;
          quantidade: number;
          etapa: EtapaReceita;
        };
        Insert: {
          id?: string;
          receita_id: string;
          insumo_id: string;
          quantidade: number;
          etapa?: EtapaReceita;
        };
        Update: Partial<
          Database["public"]["Tables"]["receita_insumos"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "receita_insumos_receita_id_fkey";
            columns: ["receita_id"];
            isOneToOne: false;
            referencedRelation: "receitas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receita_insumos_insumo_id_fkey";
            columns: ["insumo_id"];
            isOneToOne: false;
            referencedRelation: "insumos";
            referencedColumns: ["id"];
          },
        ];
      };
      notas_fiscais: {
        Row: {
          id: string;
          foto_url: string | null;
          data_compra: string;
          valor_total: number;
          status: NotaFiscalStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          foto_url?: string | null;
          data_compra: string;
          valor_total: number;
          status?: NotaFiscalStatus;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["notas_fiscais"]["Insert"]
        >;
        Relationships: [];
      };
      nota_itens: {
        Row: {
          id: string;
          nota_id: string;
          texto_original: string;
          insumo_id: string | null;
          quantidade: number;
          valor: number;
          validado: boolean;
        };
        Insert: {
          id?: string;
          nota_id: string;
          texto_original: string;
          insumo_id?: string | null;
          quantidade: number;
          valor: number;
          validado?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["nota_itens"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "nota_itens_nota_id_fkey";
            columns: ["nota_id"];
            isOneToOne: false;
            referencedRelation: "notas_fiscais";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "nota_itens_insumo_id_fkey";
            columns: ["insumo_id"];
            isOneToOne: false;
            referencedRelation: "insumos";
            referencedColumns: ["id"];
          },
        ];
      };
      producoes: {
        Row: {
          id: string;
          receita_id: string;
          produto_id: string;
          quantidade_produzida: number;
          data: string;
        };
        Insert: {
          id?: string;
          receita_id: string;
          produto_id: string;
          quantidade_produzida: number;
          data?: string;
        };
        Update: Partial<Database["public"]["Tables"]["producoes"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "producoes_receita_id_fkey";
            columns: ["receita_id"];
            isOneToOne: false;
            referencedRelation: "receitas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "producoes_produto_id_fkey";
            columns: ["produto_id"];
            isOneToOne: false;
            referencedRelation: "produtos";
            referencedColumns: ["id"];
          },
        ];
      };
      entregas: {
        Row: {
          id: string;
          pedido_id: string;
          endereco: string;
          status: EntregaStatus;
          data_saida: string | null;
          data_entrega: string | null;
        };
        Insert: {
          id?: string;
          pedido_id: string;
          endereco: string;
          status?: EntregaStatus;
          data_saida?: string | null;
          data_entrega?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["entregas"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "entregas_pedido_id_fkey";
            columns: ["pedido_id"];
            isOneToOne: false;
            referencedRelation: "pedidos";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      chat_oportunidades: { Row: Oportunidade; Relationships: [] };
      chat_remarketing_historico: { Row: Abordagem; Relationships: [] };
      chat_pendencias: { Row: Pendencia; Relationships: [] };
      chat_caixa: { Row: Conversa; Relationships: [] };
      chat_diretorio: { Row: ClienteChat; Relationships: [] };
      fidelidade_clientes: {
        Row: {
          cliente_id: string;
          nome: string;
          telefone: string;
          cookies_comprados: number;
          cookies_resgatados: number;
          cookies_no_cartao: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      metricas_site: {
        Args: { p_inicio: string; p_fim: string; p_campanha: string | null };
        Returns: MetricasSite;
      };
      gerenciar_cardapio: {
        Args: { p_ids: string[]; p_acao: "arquivar" | "restaurar" | "excluir"; p_arquivados: boolean };
        Returns: undefined;
      };
      chat_registrar_abordagem: {
        Args: { p_chave: string; p_referencia: string; p_motivo: Oportunidade["motivo"]; p_conversa: string; p_numero: string; p_id: string; p_cliente: string | null; p_faltam: number | null };
        Returns: boolean;
      };
      chat_indicadores_agente: {
        Args: { p_dias: number };
        Returns: IndicadoresAgente;
      };
      chat_criar_pedido: {
        Args: {
          p_cliente: string;
          p_itens: Database["public"]["Functions"]["criar_pedido_crm"]["Args"]["p_itens"];
          p_embalagens: { insumo_id: string; quantidade: number }[];
          p_observacoes: string | null;
          p_abertos: string[];
        };
        Returns: string;
      };
      resumo_caixa: {
        Args: { p_inicio: string; p_fim: string; p_antes?: number };
        Returns: ResumoCaixa;
      };
      ajustar_saldo_caixa: {
        Args: { p_saldo: number; p_motivo: string; p_revisao: number };
        Returns: number;
      };
      validar_item_nota_crm: {
        Args: { p_nota_id: string; p_item_id: string; p_insumo_id: string; p_quantidade: number; p_valor: number };
        Returns: string;
      };
      registrar_acerto_crm: {
        Args: {
          p_pedido: string; p_valor: number; p_data: string | null; p_obs: string | null;
          p_itens: { produtoId: string; qtdEntregue: number; qtdSobra: number; destino: EncomendaDestinoSobra; precoUnitario: number }[];
        };
        Returns: string;
      };
      desfazer_acerto_crm: {
        Args: { p_acerto: string };
        Returns: undefined;
      };
      salvar_meta_crm: {
        Args: {
          p_id: string | null;
          p_objetivo: string;
          p_competencia: string | null;
          p_anual: boolean | null;
          p_semanal: boolean | null;
          p_resultados: { id?: string; descricao: string; metrica: OkrMetrica; alvo: number }[];
        };
        Returns: string;
      };
      salvar_receita_crm: {
        Args: { p_id: string | null; p_nome: string; p_rendimento: number; p_itens: { insumo_id: string; quantidade: number; etapa?: EtapaReceita }[] };
        Returns: string;
      };
      definir_finalizacoes_pedido: {
        Args: { p_pedido: string; p_finalizacoes: { insumo_id: string; quantidade: number }[]; p_revisao: number };
        Returns: undefined;
      };
      definir_embalagens_pedido: {
        Args: { p_pedido: string; p_embalagens: { insumo_id: string; quantidade: number }[]; p_revisao?: number };
        Returns: undefined;
      };
      criar_pedido_com_embalagens: {
        Args: Database["public"]["Functions"]["criar_pedido_crm"]["Args"] & {
          p_embalagens: { insumo_id: string; quantidade: number }[];
        };
        Returns: string;
      };
      criar_pedido_crm: {
        Args: {
          p_cliente_id: string;
          p_itens: { produto_id: string; quantidade: number; preco_unitario: number; composicao?: { cookieProdutoId: string; quantidade: number }[] }[];
          p_observacoes: string | null; p_tipo_venda: PedidoTipoVenda;
          p_data_entrega: string | null; p_origem: PedidoOrigem; p_valor_liquido: number | null;
        };
        Returns: string;
      };
      registrar_producao: {
        Args: {
          p_receita_id: string;
          p_produto_id: string;
          p_quantidade: number;
          p_data?: string;
        };
        Returns: string;
      };
      atualizar_producao: {
        Args: {
          p_producao_id: string;
          p_receita_id: string;
          p_produto_id: string;
          p_quantidade: number;
          p_data?: string | null;
        };
        Returns: undefined;
      };
      ajustar_inventario_insumo: {
        Args: { p_insumo_id: string; p_quantidade_fisica: number; p_motivo: string; p_saldo_exibido: number };
        Returns: undefined;
      };
      registrar_entrada_insumo: {
        Args: {
          p_insumo_id: string;
          p_quantidade: number;
          p_valor_pago: number;
          p_data?: string | null;
        };
        Returns: string;
      };
      editar_lote_insumo: {
        Args: {
          p_lote_id: string;
          p_quantidade: number;
          p_valor_pago: number;
          p_data: string | null;
        };
        Returns: undefined;
      };
      excluir_lote_insumo: {
        Args: { p_lote_id: string };
        Returns: undefined;
      };
      estornar_producao: {
        Args: { p_producao_id: string };
        Returns: undefined;
      };
      buscar_cliente_por_telefone: {
        Args: { p_telefone: string };
        Returns: { id: string; nome: string; endereco: string | null }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
