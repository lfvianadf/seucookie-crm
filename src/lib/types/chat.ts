import type { PedidoOrigem, PedidoStatus } from "./database";

export type Numero = {
  id: string;
  nome: string;
  telefone: string | null;
  estado: "conectado" | "conectando" | "desconectado";
};

export type Contato = {
  id: string;
  telefone: string;
  nome: string | null;
  nome_whatsapp: string | null;
  foto_whatsapp: string | null;
  apelidos: string[];
  cliente_id: string | null;
};

type Atendimento = {
  id: string;
  numero_id: string;
  contato_id: string;
  arquivada: boolean;
  nao_lidas: number;
  previa: string;
  ultima_em: string | null;
  atendimento: "novo" | "aguardando" | "equipe";
  aviso_repasse: string | null;
};

export type Conversa = Omit<Atendimento, "atendimento"> & Omit<Contato, "id"> & {
  atendimento: Atendimento["atendimento"] | "agente";
  agente_respondendo: boolean;
  perfil_whatsapp_em: string | null;
  atividade: string;
  cliente_nome: string | null;
  cliente_telefone: string | null;
  cliente_confirmado: boolean;
  busca: string;
};

export type ClienteChat = Omit<Contato, "id" | "cliente_id"> & {
  cliente_id: string;
  cliente_nome: string;
  cliente_telefone: string;
  vinculo: string | null;
  contato_id: string | null;
  busca: string;
};

export type NotaAgente = { interesse: string; pedido: string; valor: string; pendencia: string };

export type Mensagem = {
  id: string;
  conversa_id: string;
  numero_id: string;
  saida: boolean;
  externo_id: string | null;
  editada_em: string | null;
  apagada_em: string | null;
  pedido_agente_id: string | null;
  resposta_agente_a: string | null;
  decisao_agente: "continuar" | "humano" | "pedido" | "conferir" | "anexo" | null;
  nota_agente: NotaAgente | null;
  importada: boolean;
  via_kanban: boolean;
  estado: "recebida" | "enviando" | "enviada" | "entregue" | "lida" | "falhou" | "incerta";
  texto: string;
  tipo: "texto" | "imagem" | "audio" | "video" | "documento";
  arquivo: string | null;
  arquivo_nome: string | null;
  mime: string | null;
  criada_em: string;
};

export type Configuracao = {
  nome: string; modelo: string; ativo: boolean; atendimento: string;
  notas_internas: boolean; repasse: string;
  enviar_enter: boolean; marcar_lida: boolean; previa_links: boolean; assinatura: string;
};
export type BaseConhecimento = {
  id: string; titulo: string; fonte: "texto" | "cardapio" | "pedidos" | "retirada"; conteudo: string; ativa: boolean;
};
export type Atalho = { id: string; codigo: string; titulo: string; mensagem: string; agente: boolean };
export type NoFluxo = "gatilho" | "cliente" | "aviso" | "equipe";
export type Posicoes = Partial<Record<NoFluxo,{ x: number; y: number }>>;
export type DestinoInterno = { id: string; nome: string; telefone: string };
export type Regra = {
  nome: string;
  etapa: PedidoStatus;
  origem: PedidoOrigem | null;
  numero_id: string | null;
  ao_criar: boolean;
  mensagem: string | null;
  mensagem_interna: string | null;
  destino_id: string | null;
  aviso_interno: string | null;
  posicoes?: Posicoes;
  cartao: boolean;
  ativa: boolean;
};
export type Automacao = Regra & { id: string; criada_em: string };
export type IndicadoresAgente = {
  inicio: string; fim: string; conversas: number; respostas: number; repasses: number;
  convertidas: number; pedidos: number; site: number; valor: number; recebido: number;
};

type Destinatario = {
  chave: string;
  telefone: string;
  nome: string | null;
  conversa_id: string | null;
};
export type Oportunidade = Destinatario & {
  cliente_id: string | null;
  numero_id: string | null;
  motivo: "compra" | "interesse" | "fidelidade";
  revisao: string;
  referencia: string;
  atividade: string;
  faltam: number | null;
};
export type RegraRemarketing = Pick<Oportunidade, "motivo" | "revisao"> & {
  ativa: boolean;
  horas_inativas: number;
  dias_historico: number | null;
  dias_recontato: number;
  usar_cliente: boolean;
  usar_agente: boolean;
  termos: string[];
  max_faltam: number | null;
  mensagem: string | null;
};
export type Abordagem = Destinatario & {
  motivo: Oportunidade["motivo"] | null;
  abordado_em: string | null;
  estado: Mensagem["estado"] | null;
  pausado: boolean;
};

export type Pendencia = {
  pedido_id: string | null;
  conversa_id: string | null;
  cliente_id: string | null;
  nome: string | null;
  telefone: string;
  origem: PedidoOrigem | null;
  status: PedidoStatus | null;
  atividade: string;
  valor: number | null;
  pagamento: "pix" | "cartao" | "pagamento" | null;
  logistica: boolean;
  link_cartao_enviado_em: string | null;
  detalhe: string | null;
};

export type AvisoEquipe = {
  id: string; pedido_id: string; conversa_id: string | null; titulo: string; texto: string;
  criado_em: string; data_pedido: string; lido_em: string | null;
};
export type Disparo = {
  id: string;
  automacao_id: string;
  destino: "cliente" | "equipe";
  nome: string;
  pedido_id: string;
  numero_id: string;
  etapa: PedidoStatus;
  estado: "pendente" | "processando" | "enviado" | "falhou" | "ignorado" | "incerto";
  erro: string | null;
  conversa_id: string | null;
  criado_em: string;
  atualizado_em: string;
};

type Tabela<Linha, Atualizacao = never, Insercao = never> = {
  Row: Linha;
  Insert: Insercao;
  Update: Atualizacao;
  Relationships: [];
};

export type ChatTabelas = {
  chat_remarketing_regras: Tabela<RegraRemarketing, Omit<RegraRemarketing, "motivo">>;
  chat_remarketing: Tabela<{
    telefone: string; pausado: boolean; mensagem_id: string | null; referencia: string | null;
    conversa_id: string | null; motivo: Abordagem["motivo"]; abordado_em: string | null;
  }, { pausado: boolean }, { telefone: string; pausado: boolean }>;
  chat_equipe: Tabela<{ usuario_id: string; gerencia_integracoes: boolean }>;
  chat_numeros: Tabela<Numero & { credencial_removida: boolean }, Pick<Numero, "nome">>;
  chat_contatos: Tabela<Contato, Partial<Pick<Contato, "nome" | "apelidos" | "cliente_id">>, Omit<Contato, "id" | "nome_whatsapp" | "foto_whatsapp">>;
  chat_conversas: Tabela<Atendimento, Partial<Pick<Atendimento, "arquivada" | "nao_lidas" | "atendimento">>>;
  chat_mensagens: Tabela<Mensagem>;
  chat_agente: Tabela<Configuracao & { id: boolean }, Partial<Configuracao>>;
  chat_bases: Tabela<BaseConhecimento, Partial<Omit<BaseConhecimento,"id">>, Omit<BaseConhecimento,"id">>;
  chat_atalhos: Tabela<Atalho, Omit<Atalho, "id">, Omit<Atalho, "id">>;
  chat_destinos_internos: Tabela<DestinoInterno, never, Omit<DestinoInterno,"id">>;
  chat_automacoes: Tabela<Automacao, Partial<Regra>, Regra>;
  chat_disparos: Tabela<Disparo>;
  chat_avisos: Tabela<AvisoEquipe & { automacao_id: string | null; etapa: PedidoStatus | null }, Pick<AvisoEquipe, "lido_em">>;
};
