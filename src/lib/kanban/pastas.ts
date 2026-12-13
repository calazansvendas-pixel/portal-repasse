// A pasta operacional (um card do Kanban): alertas, instrução, resumo no tempo e mensagem.
// Módulo puro: usado pela tela, pelo servidor e pelos testes.
import { etapaDoCatalogo, rotuloDaEtapa } from "@/lib/etapas/catalogo";
import type { Regra } from "@/lib/etapas/regras";
import type { EstadoPasta } from "@/lib/kanban/lotes";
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

export function alertasDaPasta(p: PastaOperacional, parametros: Parametros = PARAMETROS_PADRAO, agora = new Date()): Alerta[] {
  const alertas: Alerta[] = [];
  const etapa = etapaDoCatalogo(p.etapa);
  const naEtapa = diasDesde(p.etapaDesde, agora);
  if (p.etapa === "0.80") alertas.push({ id: "meta080", rotulo: "META: ZERAR 0.80", detalhe: "Virar imediatamente para a etapa correta.", tom: "critico" });
  if (etapa?.slaDias && naEtapa > etapa.slaDias) {
    alertas.push({ id: "sla", rotulo: "SLA vencido", detalhe: `${naEtapa} dias nesta etapa (prazo: ${etapa.slaDias}).`, tom: "critico" });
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

/** A instrução direta do card: o primeiro parágrafo da regra e o que a observação e os alertas pedem. */
export function oQueFazer(regra: Regra, p: PastaOperacional, alertas: Alerta[]): string[] {
  const itens = [regra.acao.split(/\n\s*\n/)[0].trim()].filter(Boolean);
  if (p.etapa === "3.99" && pediuOutraEquipe(p)) itens.push("A observação cita outra equipe: explique a transferência pela regra de 30 dias.");
  if (alertas.some((a) => a.id === "faixa4")) itens.push("Avise o corretor: se vender na Faixa 4, será necessária uma reavaliação.");
  if (alertas.some((a) => a.id === "dias25")) itens.push("Priorize: a pasta está perto dos 30 dias.");
  return itens;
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

export function mensagemDaPasta(
  regra: Regra,
  p: PastaOperacional,
  opcoes: { modo?: string; falouPorTelefone?: boolean; parametros?: Parametros; agora?: Date } = {}
): string {
  const parametros = opcoes.parametros ?? PARAMETROS_PADRAO;
  const base = montarMensagem(
    { mensagens: semImovel(regra.mensagens) },
    { etapa: p.etapa, cliente: p.cliente, produto: p.empreendimento, unidade: p.unidade, observacao: p.observacao, financiamento: p.financiamento },
    { ...opcoes, parametros }
  );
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
