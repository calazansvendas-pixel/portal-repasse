// As 26 etapas oficiais com a sugestão padrão de cada uma: cargo, prazo, destino e passo a passo.
// O que o gestor edita no Painel de Controle é gravado por cima disto. Módulo puro.

export type CargoRegra = "assistente" | "analista" | "coordenador" | "gerencia";

export const CARGOS_REGRA: { id: CargoRegra; nome: string }[] = [
  { id: "assistente", nome: "Assistente" },
  { id: "analista", nome: "Analista" },
  { id: "coordenador", nome: "Coordenador" },
  { id: "gerencia", nome: "Gerente" },
];

export const nomeDoCargoRegra = (id: CargoRegra) => CARGOS_REGRA.find((c) => c.id === id)!.nome;

export interface Etapa {
  codigo: string;
  nome: string;
  cargo: CargoRegra;
  /** Próximos destinos possíveis; o primeiro é o sugerido. */
  destinos: string[];
  /** Prazo em dias corridos; null = sem prazo. */
  slaDias: number | null;
  acao: string;
  passos: string[];
  /** Já há crédito aprovado: quem desiste é arquivado (0.15) em vez de cancelado (3.99). */
  creditoAprovado: boolean;
}

function e(codigo: string, nome: string, destinos: string[], slaDias: number | null, acao: string, passos: string[], extra: Partial<Pick<Etapa, "cargo" | "creditoAprovado">> = {}): Etapa {
  return { codigo, nome, destinos, slaDias, acao, passos, cargo: "assistente", creditoAprovado: false, ...extra };
}

const APROVADO = { creditoAprovado: true };
const COBRAR_DOCUMENTOS = ["Conferir o campo Observações", "Ligar para o corretor e listar o que falta", "Combinar a previsão de envio", "Formalizar por mensagem"];
const CONFERIR_CREDITO = ["Conferir valores, sistema de amortização e validade da aprovação", "Ligar para o corretor e alinhar a unidade desejada", "Combinar o lançamento do fluxo no VIMOB"];

export const ETAPAS_26: Etapa[] = [
  e("0.01", "Inclusão da pasta", ["0.99", "3.99"], 5, "Conferir o cadastro e os documentos anexados e ligar para o corretor com o que falta.", [
    "RG e CPF (ou CNH)",
    "Comprovante de residência atualizado",
    "Certidão de estado civil (nascimento, casamento ou averbação)",
    "Comprovantes de renda",
    "Recibo de entrega do Imposto de Renda (IRPF)",
    "Declaração completa do Imposto de Renda (IRPF)",
    "Extrato atualizado do FGTS",
    "Carteira de Trabalho completa (CTPS digital ou física)",
    "Conferir o campo Observações da planilha",
  ]),
  e("0.04", "Apontamento / CONRES", ["0.99", "3.99"], 5, "Diagnosticar o apontamento descrito na observação e ligar para o corretor para conduzir a regularização.", [
    "Identificar o tipo de apontamento (CONRES, SERASA, BACEN, Receita)",
    "Ligar para o corretor e explicar o que precisa ser regularizado",
    "Combinar a previsão de regularização",
  ]),
  e("0.07", "Documentação pendente", ["0.99", "3.99"], 5, "Cobrar do corretor, por telefone, os documentos pendentes descritos na observação.", COBRAR_DOCUMENTOS),
  e("0.15", "Pasta arquivada com crédito aprovado", [], null, "Registrar o motivo do arquivamento e avisar o corretor de que a pasta foi arquivada.", ["Registrar o motivo", "Ligar para o corretor"], APROVADO),
  e("0.80", "Pasta em tratamento Comercial", [], 1, "Transição: descobrir a situação real e mover a pasta para a etapa correta. A meta é esta etapa ficar zerada.", [
    "Entender o motivo de a pasta estar em tratamento",
    "Ligar para o corretor / imobiliária",
    "Mover a pasta para a etapa correta",
  ]),
  e("0.99", "Pasta completa", ["2.05", "3.10", "3.11"], 2, "Acompanhar a fila de análise e cobrar o retorno do correspondente.", ["Confirmar que a pasta entrou na fila de análise", "Acompanhar o retorno do correspondente", "Atualizar o corretor sobre o andamento"], { cargo: "analista" }),
  e("1.17", "Documentação incompleta", ["0.99", "3.99"], 5, "Ligar para o corretor e cobrar o que falta para a documentação ficar em ordem.", COBRAR_DOCUMENTOS),
  e("2.05", "Crédito Aprovado", ["3.07", "0.15"], 5, "Conferir a aprovação, ligar para o corretor e apoiar o lançamento da proposta.", CONFERIR_CREDITO, APROVADO),
  e("2.051", "Ajustes Comercial Propostas", ["3.07", "0.15"], 5, "Conduzir os ajustes comerciais da proposta junto ao corretor.", ["Entender o ajuste pedido", "Ligar para o corretor", "Registrar o combinado"], APROVADO),
  e("2.07", "Cancelamento avaliação válida - SR", [], 3, "Acompanhar na agência o cancelamento da avaliação válida para liberar a reavaliação.", ["Registrar o pedido na agência", "Acompanhar o retorno", "Encaminhar para reavaliação"], { cargo: "analista" }),
  e("2.08", "Autorização da agência para alteração cadastral", [], 3, "Acompanhar na agência a autorização da alteração cadastral para liberar a reavaliação.", ["Enviar o pedido à agência", "Acompanhar a fila e o retorno", "Encaminhar para reavaliação"], { cargo: "analista" }),
  e("2.09", "Crédito não aprovado", ["3.99"], 5, "Ligar para o corretor, explicar o retorno e avaliar uma reanálise.", ["Conferir o motivo na observação", "Ligar para o corretor", "Definir: reanálise ou cancelamento"]),
  e("3.07", "Fluxo ajustado - análise interna", ["3.90", "0.15"], 5, "Verificar o lançamento da proposta e registrar se está identificado ou se precisa de ajuste.", ["Conferir proponentes", "Conferir o fluxo contra a regra comercial", "Ligar para o corretor confirmando as datas"], APROVADO),
  e("3.10", "MCMV - Crédito aprovado", ["3.07", "0.15"], 5, "Conferir a aprovação MCMV, ligar para o corretor e combinar o fluxo de pagamento.", CONFERIR_CREDITO, APROVADO),
  e("3.11", "SBPE - Crédito aprovado", ["3.07", "0.15"], 5, "Conferir a aprovação SBPE, ligar para o corretor e combinar o fluxo de pagamento.", CONFERIR_CREDITO, APROVADO),
  e("3.90", "Fluxo aprovado - documentos e pesquisas", ["5.03"], 2, "Conferir documentos e pesquisas para liberar a emissão do contrato.", ["Conferir documentos", "Conferir pesquisas cadastrais", "Liberar para emissão do contrato"], { cargo: "analista", creditoAprovado: true }),
  e("3.99", "Venda cancelada", [], null, 'Registrar o cancelamento. Se foi "solicitada por outra equipe", reportar a transferência pela regra dos 30 dias.', ["Registrar o motivo", "Verificar se há transferência pela regra dos 30 dias", "Ligar para o corretor"]),
  e("4.03", "Crédito aprovado pela Direto", ["3.07", "0.15"], 5, "Conferir a aprovação da financeira Direto, ligar para o corretor e combinar o fluxo.", CONFERIR_CREDITO, APROVADO),
  e("5.03", "Emissão do contrato", ["5.05", "5.07"], 2, "Acompanhar a emissão e orientar o corretor a conferir tudo antes de assinar.", ["Contrato + Checklist + Aditivo do ITBI", "Ligar para o corretor: conferir antes de assinar", "Ordem: Corretor, Fiador, 1º Proponente, 2º Proponente", "Informar as taxas de assinatura Caixa"], APROVADO),
  e("5.04", "Emissão de contratos - documentos pendentes", ["5.03"], 5, "Cobrar do corretor os documentos que travam a emissão do contrato.", COBRAR_DOCUMENTOS, APROVADO),
  e("5.05", "Emissão boleto sinal", ["5.06"], 2, "Enviar o boleto por e-mail ao corretor, com a carta de boas-vindas, e ligar para confirmar.", ["Enviar o boleto por e-mail ao corretor (nunca WhatsApp)", "Pedir que encaminhe o e-mail completo ao cliente, com a carta de boas-vindas", "Ordem de assinatura: Corretor, Fiador, 1º Proponente, 2º Proponente", "Ligar para confirmar o recebimento"], APROVADO),
  e("5.06", "Aguardando pagamento de sinal", ["5.07", "5.17"], 3, "Confirmar com o corretor o pagamento do sinal; reenviar o boleto por e-mail se preciso.", ["Verificar se o pagamento consta", "Ligar para o corretor", "Se preciso, reenviar o e-mail completo com o boleto"], APROVADO),
  e("5.07", "Contrato emitido SEM SINAL", ["5.17"], 3, "Acompanhar as assinaturas na ordem correta.", ["Contrato + Checklist + Aditivo do ITBI", "1º Corretor, 2º Fiador (se houver), 3º 1º Proponente, 4º 2º Proponente", "Ligar para o corretor: conferir antes de assinar"], APROVADO),
  e("5.17", "Conferência geral pós-sinal e assinaturas", ["9.01"], 2, "Fazer a conferência geral pós-sinal e das assinaturas.", ["Sinal confirmado", "Todas as assinaturas, na ordem", "Contrato, Checklist e Aditivo do ITBI arquivados"], { cargo: "analista", creditoAprovado: true }),
  e("9.01", "Venda confirmada / Pendências finais", ["9.09"], 5, "Resolver as pendências finais com o corretor para concluir a pasta.", ["Listar as pendências da observação", "Ligar para o corretor", "Confirmar a solução de cada pendência"], APROVADO),
  e("9.09", "Pasta concluída / Finalizada", [], null, "Pasta finalizada, sem pendências.", [], APROVADO),
];

const POR_CODIGO = new Map(ETAPAS_26.map((x) => [x.codigo, x]));
export const etapaDoCatalogo = (codigo: string): Etapa | undefined => POR_CODIGO.get(codigo);
export const rotuloDaEtapa = (codigo: string) => `${codigo} - ${POR_CODIGO.get(codigo)?.nome ?? "Etapa"}`;
