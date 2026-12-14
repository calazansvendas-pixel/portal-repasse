// Política oficial das etapas (27, desde a inclusão da 2.04; o nome "26 etapas" ficou): cargo, prazo, destino, ação e checklist de cada uma.
// O que o gestor edita no Painel de Controle é gravado por cima disto. Módulo puro.

export type CargoRegra = "assistente" | "analista" | "coordenador" | "gerencia";

export const CARGOS_REGRA: { id: CargoRegra; nome: string }[] = [
  { id: "assistente", nome: "Assistente" },
  { id: "analista", nome: "Analista" },
  { id: "coordenador", nome: "Coordenador" },
  { id: "gerencia", nome: "Gerente" },
];

export const nomeDoCargoRegra = (id: CargoRegra) => CARGOS_REGRA.find((c) => c.id === id)!.nome;

/** Destinos que não são uma das 26 etapas. */
export const DESTINOS_ESPECIAIS = ["Reavaliação", "Reanálise"];

export interface Etapa {
  codigo: string;
  nome: string;
  cargo: CargoRegra;
  /** Próximos destinos possíveis (código ou destino especial); o primeiro é o sugerido. */
  destinos: string[];
  /** Para onde vai se o cliente não continuar; "" = não se aplica. */
  seNaoContinuar: string;
  /** Prazo em dias úteis (segunda a sexta); null = sem prazo. */
  slaDias: number | null;
  acao: string;
  passos: string[];
}

function e(codigo: string, nome: string, slaDias: number | null, destinos: string[], seNaoContinuar: string, acao: string, passos: string[], cargo: CargoRegra = "assistente"): Etapa {
  return { codigo, nome, slaDias, destinos, seNaoContinuar, acao, passos, cargo };
}

const CONFERIR_CAIXA = "Conferir Portal × Simulação Caixa";
const FAIXA_4 = "Gatilho Faixa 3 → Faixa 4: avaliação abaixo de R$ 400 mil e renda de R$ 5 mil a R$ 9,6 mil — avisar sobre reavaliação se vender na Faixa 4";
const ALERTA_25 = "Alerta de 25 dias (regra dos 30 dias)";

const ETAPAS_BASE: Etapa[] = [
  e("0.01", "Inclusão da pasta", 5, ["0.99"], "3.99",
    "Conferir cadastro e documentos no Portal. Se já inseriu tudo, virar para 0.99; se faltar, ligar cobrando os itens literais e a virada para 0.99.",
    ["Conferir cadastro no Portal", "Conferir os documentos anexados", "Virar a pasta para 0.99 / cobrar virada"]),
  e("0.04", "Apontamento / CONRES", 5, ["0.99"], "3.99",
    "Ler o apontamento/CONRES literal e ligar alinhando regularização, comprovante de baixa e virada para reanálise.",
    ["Ler o apontamento / CONRES", "Alinhar a regularização", "Receber o comprovante de baixa", "Virar a pasta para reanálise"]),
  e("0.07", "Documentação pendente", 5, ["0.99"], "3.99",
    "Conferir as pendências literais. Se já subiu, virar para 0.99; senão, ligar cobrando os itens e a virada.",
    ["Conferir as pendências no Portal", "Virar a pasta para 0.99 / cobrar virada"]),
  e("0.15", "Pasta arquivada com crédito aprovado", null, [], "",
    "Conferir o arquivamento (crédito aprovado sem continuidade) e encerrar sem cobrança ativa.",
    ["Conferir o arquivamento", "Encerrar a pasta"]),
  e("0.80", "Pasta em tratamento Comercial", 1, ["0.99", "0.07", "3.07", "3.99"], "3.99",
    "META: ZERAR 0.80. Etapa de transição: finalizar a tratativa comercial, ligar se depender do corretor e virar imediatamente para a etapa correta (0.99, 0.07, 3.07 ou 3.99).",
    ["Finalizar a tratativa comercial", "Virar a pasta para a etapa correta"]),
  e("0.99", "Pasta completa", 2, ["2.05", "3.10", "3.11"], "3.99",
    "Monitorar a análise inicial. Zero Comprometimento: nunca afirmar que a pasta está 100% completa ou aprovada.",
    ["Confirmar a entrada em análise", "Acompanhar o retorno da análise inicial"],
    "analista"),
  e("1.17", "Documentação incompleta", 5, ["0.99"], "3.99",
    "Ligar cobrando os itens literais da Observação e a virada para 0.99.",
    ["Conferir os itens pendentes", "Virar a pasta para 0.99 / cobrar virada"]),
  e("2.04", "Análise de crédito na agência", 3, ["2.05", "3.10"], "3.99",
    "Acompanhar a análise de crédito na agência da Caixa junto ao correspondente e ao gerente, tratar o que a agência pedir e manter o corretor posicionado. Nunca antecipar aprovação.",
    ["Confirmar o envio à agência da Caixa", "Acompanhar com o correspondente / gerente", "Posicionar o corretor"], "analista"),
  e("2.05", "Crédito Aprovado", 5, ["3.07"], "0.15",
    "Conferir Portal × Simulação Caixa e ligar acompanhando o fluxo e a virada para 3.07.\n\n" + `${FAIXA_4}. ${ALERTA_25}.`,
    [CONFERIR_CAIXA, "Alinhar o fluxo", "Virar a pasta para 3.07 / cobrar virada"]),
  e("2.051", "Ajustes Comercial Propostas", 5, ["3.07"], "0.15",
    "Conferir a sugestão de fluxo/ajuste enviada e ligar cobrando o retorno e a virada para 3.07.",
    ["Conferir a sugestão de fluxo / ajuste", "Virar a pasta para 3.07 / cobrar virada"]),
  e("2.07", "Cancelamento avaliação válida - SR", 3, ["Reavaliação"], "3.99",
    "Acompanhar a agência Caixa e posicionar o corretor.",
    ["Acompanhar o pedido na agência Caixa", "Posicionar o corretor"], "analista"),
  e("2.08", "Autorização agência alteração cadastral", 3, ["Reavaliação"], "3.99",
    "Monitorar o processamento na agência Caixa e posicionar o corretor.",
    ["Acompanhar o processamento na agência Caixa", "Posicionar o corretor"], "analista"),
  e("2.09", "Crédito não aprovado", 5, ["Reanálise"], "3.99",
    "Ligar informando o motivo literal da não aprovação e avaliar composição de renda ou alternativa de fluxo.",
    ["Conferir o motivo da não aprovação", "Informar o corretor", "Avaliar composição de renda ou outro fluxo"]),
  e("3.07", "Fluxo ajustado - análise interna", 5, ["3.90"], "0.15",
    "Conferir a proposta no Vimob × simulador. Lançamento identificado: Zero Comprometimento (nunca dizer \"correto\"). Ajuste necessário: descrever o ajuste e pedir a virada para 3.07.",
    ["Conferir a proposta no Vimob × simulador", "Definir o resultado do lançamento", "Posicionar o corretor"]),
  e("3.10", "MCMV - Crédito aprovado", 5, ["3.07"], "0.15",
    "Conferir Portal × Simulação Caixa e ligar alinhando fluxo, fiador, pendências literais e a virada para 3.07.\n\n" + `${FAIXA_4}. ${ALERTA_25}.`,
    [CONFERIR_CAIXA, "Alinhar fluxo e fiador", "Virar a pasta para 3.07 / cobrar virada"]),
  e("3.11", "SBPE - Crédito aprovado", 5, ["3.07"], "0.15",
    "Conferir Portal × Simulação Caixa e ligar alinhando o fluxo e as pendências literais para virar para 3.07.\n\n" + `${ALERTA_25}.`,
    [CONFERIR_CAIXA, "Alinhar o fluxo", "Virar a pasta para 3.07 / cobrar virada"]),
  e("3.90", "Fluxo aprovado - docs e pesquisas", 2, ["5.03"], "0.15",
    "Conduzir a análise interna de documentos e pesquisas e posicionar o corretor reproduzindo o sistema/observação.",
    ["Analisar os documentos", "Conferir as pesquisas", "Posicionar o corretor"], "analista"),
  e("3.99", "Venda cancelada", null, [], "",
    "Encerramento. Se a observação citar \"solicitada por outra equipe\", explicar a transferência pela regra de 30 dias.",
    ["Conferir o motivo do cancelamento", "Encerrar a pasta"]),
  e("4.03", "Crédito aprovado pela Direto", 5, ["3.07"], "0.15",
    "Conferir Portal × Aprovação/Simulação da financeira Direto (não é Caixa), montar a simulação de fluxo, ligar e cobrar a virada para 3.07.",
    ["Conferir Portal × Aprovação / Simulação da Direto", "Montar a simulação de fluxo", "Virar a pasta para 3.07 / cobrar virada"]),
  e("5.03", "Emissão do contrato", 2, ["5.05", "5.07"], "0.15",
    "Ligar reforçando a conferência obrigatória e a ordem de assinatura (1º Corretor → 2º Fiador → 3º 1º Proponente → 4º 2º Proponente), avisar as taxas Caixa (MCMV: R$ 650,00 | SBPE: R$ 2.000,00) e repassar os alertas literais.",
    ["Conferir contrato, checklist e aditivo do ITBI", "Colher as assinaturas na ordem", "Informar as taxas Caixa"]),
  e("5.04", "Emissão contratos - docs pendentes", 5, ["5.03"], "0.15",
    "Ligar cobrando as pendências literais e a virada para 5.03.",
    ["Receber os documentos pendentes", "Virar a pasta para 5.03 / cobrar virada"]),
  e("5.05", "Emissão boleto sinal", 2, ["5.06"], "0.15",
    "Avisar que o boleto vai por e-mail junto com a carta de boas-vindas e reforçar que o corretor encaminhe o e-mail completo (nunca o boleto solto).",
    ["Enviar o boleto por e-mail com a carta de boas-vindas", "E-mail completo encaminhado ao cliente"]),
  e("5.06", "Aguardando pagamento de sinal", 3, ["5.07", "5.17"], "0.15",
    "Ligar confirmando o envio do e-mail completo (boleto + carta), acompanhar o pagamento antes do vencimento e cobrar o comprovante no portal.",
    ["Confirmar o envio do e-mail completo", "Comprovante de pagamento no Portal"]),
  e("5.07", "Contrato emitido SEM SINAL", 3, ["5.17"], "0.15",
    "Ligar acompanhando a conferência e a ordem de assinatura (Corretor → Fiador → 1º Prop. → 2º Prop.) do contrato, checklist e aditivo do ITBI.",
    ["Conferir contrato, checklist e aditivo do ITBI", "Colher as assinaturas na ordem"]),
  e("5.17", "Conferência geral pós-sinal e assinaturas", 2, ["9.01"], "0.15",
    "Com sinal pago e assinaturas conferidas, conduzir a conferência geral completa pela Morar e liberar a imputação na 9.01.",
    ["Confirmar o sinal pago", "Conferir todas as assinaturas", "Conferência geral pela Morar", "Liberar a imputação na 9.01"], "analista"),
  e("9.01", "Venda confirmada / pendências finais", 5, ["9.09"], "0.15",
    "Venda imputada (indicador de exceções da Diretoria de Crédito). Ligar parabenizando e cobrando averbações e pendências literais para zerar na 9.09.",
    ["Cobrar averbações e pendências", "Zerar as pendências para virar 9.09"]),
  e("9.09", "Pasta concluída / Finalizada", null, [], "",
    "Confirmar zero pendências e concluir o card.",
    ["Confirmar zero pendências", "Concluir a pasta"]),
];

// Etapas novas chegam pelas planilhas e ficam gravadas na própria regra (`nomeEtapa`). O catálogo em
// uso é a base acima mais elas; servidor e tela o recarregam a partir das regras lidas.

export interface EtapaExtra {
  codigo: string;
  /** Sem o código: "Análise de crédito na agência". */
  nome: string;
}

export const CODIGO_DE_ETAPA = /^\d{1,2}\.\d{2,3}$/;
export const PRAZO_ETAPA_NOVA = 3;

const BASE = new Map(ETAPAS_BASE.map((x) => [x.codigo, x]));
export const etapaDaBase = (codigo: string) => BASE.has(codigo);

/** Ordem natural: 2.05, 2.051, 2.06, …, 10.01. */
export function compararCodigos(a: string, b: string): number {
  const [grupoA, itemA = ""] = a.split(".");
  const [grupoB, itemB = ""] = b.split(".");
  return Number(grupoA) - Number(grupoB) || (itemA < itemB ? -1 : itemA > itemB ? 1 : 0);
}

/** O catálogo em uso, sempre na ordem dos códigos. */
export const ETAPAS_26: Etapa[] = [...ETAPAS_BASE];
const POR_CODIGO = new Map(BASE);

/** 0.xx, 4.xx e 5.xx são do Assistente; os demais, do Analista. */
const cargoDoGrupo = (codigo: string): CargoRegra => (["0", "4", "5"].includes(codigo.split(".")[0]) ? "assistente" : "analista");

/** A definição padrão de uma etapa que não está na base. */
export function etapaNova(codigo: string, nome: string): Etapa {
  const proxima = ETAPAS_26.find((x) => compararCodigos(x.codigo, codigo) > 0)?.codigo;
  return e(codigo, nome, PRAZO_ETAPA_NOVA, proxima ? [proxima] : [], "3.99",
    `Conferir o andamento da etapa ${codigo} - ${nome} no Portal de Repasse, validar as pendências registradas na observação e alinhar os próximos passos com o corretor.`,
    ["Conferir o andamento no Portal de Repasse", "Validar as pendências da observação", "Alinhar os próximos passos com o corretor"],
    cargoDoGrupo(codigo));
}

/** Troca as etapas novas em uso. Código que já existe na base é ignorado: a base vence. */
export function redefinirEtapas(extras: EtapaExtra[]): void {
  const novas = new Map(extras.filter((x) => !BASE.has(x.codigo) && CODIGO_DE_ETAPA.test(x.codigo) && x.nome).map((x) => [x.codigo, x.nome]));
  const todas = [...ETAPAS_BASE, ...[...novas].map(([codigo, nome]) => e(codigo, nome, null, [], "", "", []))];
  ETAPAS_26.splice(0, ETAPAS_26.length, ...todas.sort((a, b) => compararCodigos(a.codigo, b.codigo)));
  // Só com a lista inteira em ordem dá para saber qual é a próxima de cada uma.
  ETAPAS_26.forEach((x, i) => {
    if (novas.has(x.codigo)) ETAPAS_26[i] = etapaNova(x.codigo, x.nome);
  });
  POR_CODIGO.clear();
  for (const x of ETAPAS_26) POR_CODIGO.set(x.codigo, x);
}

/** Acrescenta às que já estão em uso. */
export const registrarEtapas = (extras: EtapaExtra[]) => redefinirEtapas([...ETAPAS_26.filter((x) => !BASE.has(x.codigo)), ...extras]);

export const etapaDoCatalogo = (codigo: string): Etapa | undefined => POR_CODIGO.get(codigo);
export const rotuloDaEtapa = (codigo: string) => `${codigo} - ${POR_CODIGO.get(codigo)?.nome ?? "Etapa"}`;
