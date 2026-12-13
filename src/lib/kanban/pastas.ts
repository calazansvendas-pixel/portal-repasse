// A pasta operacional (um card do Kanban): alertas, instrução, resumo no tempo e mensagem.
// Módulo puro: usado pela tela, pelo servidor e pelos testes.
import { etapaDoCatalogo, rotuloDaEtapa } from "@/lib/etapas/catalogo";
import { MENSAGENS_CONFERIDAS, mensagensSugeridas } from "@/lib/etapas/mensagens";
import type { Regra } from "@/lib/etapas/regras";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { documentosDaPasta, type ItemEspecifico } from "@/lib/kanban/documentos";
import { exigenciasDaObservacao } from "@/lib/kanban/exigencias";
import { ETAPAS_ENCERRADAS, LINHAS_DA_ACAO, estadoDoPrompt, fraseGenerica, situacaoDaEntrada, type IaMeta, type IaPendente } from "@/lib/kanban/iaCard";
import type { EstadoPasta } from "@/lib/kanban/lotes";
import type { MotivoRetorno, NotaOperacional, StatusOperacional } from "@/lib/kanban/espera";
import type { LinhaImportada } from "@/lib/kanban/planilha";
import { PARAMETROS_PADRAO, reais, type Parametros } from "@/lib/parametros";
import { montarMensagem, pracaDaPasta, responsavelPadrao, rotearPasta } from "@/lib/services/taskRouter";
import { normalize } from "@/lib/utils/texto";

export const COLECAO_PASTAS = "pastas_operacionais";

export interface Importacao {
  dataHora: string;
  nomeArquivo: string;
  etapa: string;
  observacao: string;
  /** Lote que trouxe a entrada. Ausente nas importações anteriores ao registro de lotes. */
  importId?: string;
  /** A linha da planilha, para refazer o estado quando um lote é excluído. Não vai para a tela. */
  linha?: LinhaImportada;
}

export interface PastaOperacional extends LinhaImportada {
  id: string;
  /** Desde quando a pasta está na etapa atual. */
  etapaDesde: string;
  criadoEm: string;
  atualizadoEm: string;
  historicoImportacoes: Importacao[];
  /** Lote que criou o card. */
  importIdOrigem?: string;
  /** Foto de antes do primeiro lote (pastas importadas antes de existirem lotes). */
  estadoBase?: EstadoPasta;
  /** Passos marcados por etapa (ver `chaveChecklist`) e, em "documentos", os documentos baixados. */
  checklist?: Record<string, string[]>;
  /** Documentos que a IA apontou nesta pasta. */
  documentosExtras?: string[];
  // Daqui para baixo, só as colaboradoras escrevem: a importação não sobrescreve.
  /** Itens de checklist que valem só para este card. */
  documentosEspecificos?: ItemEspecifico[];
  /** O que a IA preparou; só vale enquanto `iaMeta.hash` bater com o conteúdo atual. */
  mensagemSugeridaIA?: string;
  orientacaoIA?: string[];
  iaMeta?: IaMeta;
  /** Marcado pela importação, à espera da IA. */
  iaPendente?: IaPendente;
  /** Conteúdo em que a IA falhou: a próxima importação tenta de novo. */
  iaFalhou?: string;
  /** Anotações manuais, só com acréscimo. */
  notasOperacionais?: NotaOperacional[];
  statusOperacional?: StatusOperacional;
  aguardandoDesde?: string;
  aguardandoPrazoEm?: string;
  aguardandoMotivo?: string;
  aguardandoPorUid?: string;
  /** Último retorno à fila, para destacar o card. */
  retornoEm?: string;
  retornoMotivo?: MotivoRetorno;
}

/**
 * Identidade da pasta: o "Número" do portal. Sem ele, cliente + empreendimento + unidade, sem
 * diferença de acento ou caixa.
 */
export const chavePasta = (p: Pick<LinhaImportada, "cliente" | "empreendimento" | "unidade"> & { numero?: string }) =>
  p.numero
    ? `numero|${p.numero.trim()}`
    : [p.cliente, p.empreendimento, p.unidade].map((t) => normalize(t).replace(/[^a-z0-9]+/g, " ").trim()).join("|");

/** No card o cliente ainda não fechou compra: a mensagem não cita empreendimento nem unidade. */
const semImovel = (mensagens: Regra["mensagens"]) =>
  Object.fromEntries(Object.entries(mensagens).map(([modo, t]) => [modo, t.replace(/ \((?:\{empreendimento\}, )?unidade \{unidade\}\)/g, "")]));

/** Ponto não pode ir em nome de campo do Firestore. */
export const chaveChecklist = (etapa: string) => `e${etapa.replace(".", "_")}`;

/** Regra que vale para a pasta, a praça dela e quem cuida. */
export function distribuir(pasta: PastaOperacional, regras: Regra[], empreendimentos: { nome: string; praca: string }[]) {
  const praca = pracaDaPasta(pasta.empreendimento, pasta.praca, empreendimentos);
  // A praça já está resolvida: o roteador não precisa consultar o catálogo de novo.
  const { regra } = rotearPasta(regras, { etapa: pasta.etapa, produto: pasta.empreendimento, praca })!;
  const responsavel = regra.colaboradorNome.trim().split(" ")[0] || responsavelPadrao(regra.cargo, praca);
  return { regra, praca, responsavel };
}

const DIA = 24 * 3600_000;
const diasDesde = (data: string, agora: Date) => Math.floor((agora.getTime() - new Date(data).getTime()) / DIA);

export interface Alerta {
  id: "meta080" | "sla" | "dias25" | "faixa4";
  rotulo: string;
  detalhe: string;
  tom: "alerta" | "critico";
}

export function alertasDaPasta(p: PastaOperacional, parametros: Parametros = PARAMETROS_PADRAO, agora = new Date(), feriados?: ReadonlySet<string>): Alerta[] {
  const alertas: Alerta[] = [];
  const etapa = etapaDoCatalogo(p.etapa);
  const naEtapa = diasUteisEntre(p.etapaDesde, agora, feriados);
  if (p.etapa === "0.80") alertas.push({ id: "meta080", rotulo: "META: ZERAR 0.80", detalhe: "Virar imediatamente para a etapa correta.", tom: "critico" });
  if (etapa?.slaDias && naEtapa > etapa.slaDias) {
    alertas.push({ id: "sla", rotulo: "SLA vencido", detalhe: `${naEtapa} dias úteis nesta etapa (prazo: ${etapa.slaDias}).`, tom: "critico" });
  }
  if (["2.05", "3.10", "3.11"].includes(p.etapa)) {
    const dias = diasDesde(p.dataInclusao ? `${p.dataInclusao}T12:00:00-03:00` : p.criadoEm, agora);
    if (dias >= parametros.alertaRegra30Dias) {
      alertas.push({ id: "dias25", rotulo: "Alerta 25 dias", detalhe: `${dias} dias desde a inclusão: atenção à regra dos 30 dias.`, tom: "alerta" });
    }
  }
  const { renda, avaliacao } = p;
  if (
    ["2.05", "3.10"].includes(p.etapa) &&
    renda !== null &&
    renda >= parametros.faixa3RendaMin &&
    renda <= parametros.faixa3RendaMax &&
    (avaliacao === null || avaliacao < parametros.faixa3TetoImovel)
  ) {
    alertas.push({
      id: "faixa4",
      rotulo: "Alerta Faixa 3 → Faixa 4",
      detalhe: `Renda ${reais(renda)}${avaliacao === null ? "; a planilha não traz a avaliação, confira se é menor que " + reais(parametros.faixa3TetoImovel) : ` e avaliação ${reais(avaliacao)}`}. Se vender Faixa 4, precisa reavaliar.`,
      tom: "alerta",
    });
  }
  return alertas;
}

const pediuOutraEquipe = (p: Pick<LinhaImportada, "observacao" | "motivo">) => normalize(`${p.motivo ?? ""} ${p.observacao}`).includes("solicitada por outra equipe");

/** O bloco "Ação a seguir": o que a IA preparou para o card ou, sem isso, o próximo passo. */
export function acaoASeguir(orientacao: string[] | undefined, pendentes: number): string[] {
  // Textos gravados antes do formato curto também passam pelo filtro.
  const uteis = (orientacao ?? []).filter((f) => !fraseGenerica(f)).slice(0, LINHAS_DA_ACAO);
  if (uteis.length) return uteis;
  if (!pendentes) return ["Confira os dados da pasta e envie a mensagem ao corretor."];
  return [`Resolva ${pendentes === 1 ? "o item pendente" : `os ${pendentes} itens pendentes`} do checklist e envie a mensagem ao corretor.`];
}

/**
 * Retrato do que a IA recebeu além do conteúdo da planilha. Servidor e tela calculam por aqui: se os
 * dois divergirem, o card acusa mudança que não houve.
 */
export function estadoDaMensagem(
  pasta: PastaOperacional,
  regra: Pick<Regra, "id" | "codigo" | "acao">,
  e: { documentos: string[]; passos: string[]; modo: string; falouPorTelefone: boolean }
): string {
  return estadoDoPrompt({
    ...e,
    notas: (pasta.notasOperacionais ?? []).map((n) => n.id),
    observacao: pasta.observacao,
    motivo: pasta.motivo,
    // Trocar de card também é mudança, mesmo com o mesmo texto de regra.
    regra: regra.id === regra.codigo ? regra.acao : `${regra.id}|${regra.acao}`,
    trajetoria: situacaoDaEntrada(pasta).trajetoria,
  });
}

const FORMATO = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const dataHoraCurta = (iso: string) => FORMATO.format(new Date(iso)).replace(",", "");
export const dataCurta = (iso: string) => dataHoraCurta(iso).slice(0, 5);

const emOrdem = (historico: Importacao[]) => [...historico].sort((a, b) => a.dataHora.localeCompare(b.dataHora));

/** Uma frase por passagem de etapa, em ordem, com cada observação diferente que apareceu nela. */
export function resumoDaLinhaDoTempo(historico: Importacao[], agora = new Date()): string[] {
  const trechos: Importacao[][] = [];
  for (const item of emOrdem(historico)) {
    const atual = trechos[trechos.length - 1];
    if (atual && atual[0].etapa === item.etapa) atual.push(item);
    else trechos.push([item]);
  }
  return trechos.map((trecho, i) => {
    const primeiro = trecho[0];
    const ultimo = trecho[trecho.length - 1];
    const verbo = i === 0 ? "a pasta apareceu na etapa" : "passou para a etapa";
    let frase = `Em ${dataCurta(primeiro.dataHora)}, ${verbo} ${rotuloDaEtapa(primeiro.etapa)}.`;
    const observacoes = [...new Set(trecho.map((t) => t.observacao.trim()).filter(Boolean))];
    if (observacoes.length) frase += ` Observações: ${observacoes.map((o) => `“${o}”`).join(" → ")}.`;
    if (trecho.length > 1) frase += ` Seguiu nela em ${trecho.length} planilhas, até ${dataCurta(ultimo.dataHora)}.`;
    if (i === trechos.length - 1) {
      const dias = diasDesde(primeiro.dataHora, agora);
      frase += dias > 0 ? ` Está aqui há ${dias} ${dias === 1 ? "dia" : "dias"}.` : " Situação atual.";
    }
    return frase;
  });
}

/** Etapas em que a mensagem cobra algo do corretor. */
const COBRANCA = ["0.01", "0.04", "0.07", "1.17", "2.051", "5.04", "5.06", "9.01"];

/** A observação é da equipe: não vai colada na mensagem, mesmo que o texto da regra ainda peça. */
const BLOCO_OBSERVACAO = /(^|\n)[ \t]*(?:Observação:\s*)?\{observacao\}[ \t]*(?=\n|$)/g;

function documentosGravados(p: PastaOperacional) {
  const marcados = new Set(p.checklist?.documentos ?? []);
  const todos = documentosDaPasta(p);
  return { pendentes: todos.filter((d) => !marcados.has(d.id)).map((d) => d.texto), concluidos: todos.filter((d) => marcados.has(d.id)).map((d) => d.texto) };
}

const AJUSTE_GENERICO = "identificamos um ajuste necessário.";

/** O que falta entra antes da pergunta final; sem pergunta, a mensagem ganha uma. */
function comPendencias(mensagem: string, pendentes: string[]): string {
  const topicos = pendentes.map((d) => `• ${d}`).join("\n");
  // Frase que já anuncia a lista (termina em ":") dispensa o cabeçalho.
  const lista = (antes: string) => (antes.endsWith(":") ? topicos : `O que ainda falta:\n${topicos}`);
  const final = mensagem.match(/^([\s\S]*[.!:])\s+(\p{Lu}(?:(?![.!?]\s)[^\n])*\?)$/u);
  return final ? `${final[1]}\n\n${lista(final[1])}\n\n${final[2]}` : `${mensagem}\n\n${lista(mensagem)}\n\nConsegue nos enviar esses itens para darmos andamento?`;
}

export function mensagemDaPasta(
  regra: Regra,
  p: PastaOperacional,
  opcoes: {
    modo?: string;
    falouPorTelefone?: boolean;
    parametros?: Parametros;
    agora?: Date;
    /** O checklist de documentos como está na tela; sem ele, o gravado. */
    documentos?: { pendentes: string[]; concluidos: string[] };
    /** false: sem o resumo da observação (a IA recebe a observação à parte). */
    exigencias?: boolean;
  } = {}
): string {
  const parametros = opcoes.parametros ?? PARAMETROS_PADRAO;
  const documentos = opcoes.documentos ?? documentosGravados(p);
  const cobra = COBRANCA.includes(p.etapa) || (p.etapa === "3.07" && opcoes.modo === "ajuste");
  const exigencias =
    cobra && opcoes.exigencias !== false ? exigenciasDaObservacao([p.motivo ?? "", p.observacao], documentos) : { itens: [], cobertos: [] };
  const conferidos = !documentos.pendentes.length && !exigencias.itens.length && documentos.concluidos.length > 0;
  const padrao = mensagensSugeridas(p.etapa);
  const modelos = Object.fromEntries(
    Object.entries(regra.mensagens).map(([modo, texto]) => [
      modo,
      // Só troca a sugestão original: texto escrito pelo gestor vale como está.
      conferidos && texto === padrao[modo] ? (MENSAGENS_CONFERIDAS[p.etapa] ?? texto) : texto.replace(BLOCO_OBSERVACAO, ""),
    ])
  );
  let base = montarMensagem(
    { mensagens: semImovel(modelos) },
    { etapa: p.etapa, cliente: p.cliente, produto: p.empreendimento, unidade: p.unidade, observacao: p.observacao, financiamento: p.financiamento },
    { ...opcoes, parametros }
  );
  const pendencias = ETAPAS_ENCERRADAS.includes(p.etapa)
    ? []
    : [...exigencias.itens, ...documentos.pendentes.filter((d) => !exigencias.cobertos.includes(d))];
  if (pendencias.length) {
    // Na 3.07, o que há para ajustar substitui a frase genérica.
    if (p.etapa === "3.07" && opcoes.modo === "ajuste") base = base.replace(AJUSTE_GENERICO, "precisamos ajustar o seguinte:");
    base = comPendencias(base, pendencias);
  }
  const extras: string[] = [];
  if (p.etapa === "3.99" && pediuOutraEquipe(p)) extras.push("A pasta foi solicitada por outra equipe: a transferência segue a regra dos 30 dias.");
  if (alertasDaPasta(p, parametros, opcoes.agora).some((a) => a.id === "faixa4")) {
    extras.push("Atenção: se a venda for na Faixa 4, será necessária uma nova avaliação. Me avise antes de fechar.");
  }
  const naEtapa = emOrdem(p.historicoImportacoes).filter((h) => h.dataHora >= p.etapaDesde);
  if (COBRANCA.includes(p.etapa) && naEtapa.length > 1 && dataCurta(naEtapa[0].dataHora) !== dataCurta(naEtapa[naEtapa.length - 1].dataHora)) {
    extras.push(`Esse ponto está em aberto desde ${dataCurta(naEtapa[0].dataHora)}.`);
  }
  return [base, ...extras].join("\n\n");
}
