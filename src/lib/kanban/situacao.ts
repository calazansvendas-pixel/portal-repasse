// Em que pé está cada pasta: pendente, atrasada, aguardando ou concluída. Módulo puro: tela,
// servidor e testes.
import { ETAPAS_26 } from "@/lib/etapas/catalogo";
import { slaDaRegra, type Regra } from "@/lib/etapas/regras";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { emEspera } from "@/lib/kanban/espera";
import { alertaDeDias, type PastaOperacional } from "@/lib/kanban/pastas";

/** Por quantos dias corridos um avanço de etapa aparece em "Concluídos". */
export const DIAS_DE_CONCLUIDO_RECENTE = 7;

/** A ação marcada como feita. Vale só para a passagem de etapa em que foi marcada. */
export interface Conclusao {
  em: string;
  porUid: string;
  porNome: string;
  etapaCodigo: string;
  etapaDesde: string;
  /** O que a pessoa escreveu ao concluir. */
  resumo: string;
  /** A última mensagem copiada nesta passagem, se houve. */
  mensagem: string;
}

export const concluida = (p: Pick<PastaOperacional, "conclusao" | "etapaDesde">) => !!p.conclusao && p.conclusao.etapaDesde === p.etapaDesde;

export interface Passagem {
  de: string;
  para: string;
  sentido: "avanco" | "retorno";
  em: string;
  porNome: string;
}

const ordem = (codigo: string) => {
  const i = ETAPAS_26.findIndex((e) => e.codigo === codigo);
  return i < 0 ? Number(codigo) : i;
};

/** A última troca de etapa registrada pelas planilhas. null = a pasta nunca trocou. */
export function ultimaPassagem(p: Pick<PastaOperacional, "historicoImportacoes" | "etapa">): Passagem | null {
  const historico = [...p.historicoImportacoes].sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  for (let i = historico.length - 1; i > 0; i--) {
    const [antes, depois] = [historico[i - 1], historico[i]];
    if (antes.etapa === depois.etapa) continue;
    if (depois.etapa !== p.etapa) return null;
    return { de: antes.etapa, para: depois.etapa, sentido: ordem(depois.etapa) > ordem(antes.etapa) ? "avanco" : "retorno", em: depois.dataHora, porNome: depois.porNome ?? "" };
  }
  return null;
}

/** O avanço de etapa que ainda conta como "já feito". */
export function avancoRecente(p: Pick<PastaOperacional, "historicoImportacoes" | "etapa">, agora = new Date()): Passagem | null {
  const passagem = ultimaPassagem(p);
  const limite = agora.getTime() - DIAS_DE_CONCLUIDO_RECENTE * 24 * 3600_000;
  return passagem?.sentido === "avanco" && new Date(passagem.em).getTime() >= limite ? passagem : null;
}

/** Passou do SLA do card, ou atingiu os dias do gatilho. `dias` é o quanto aparece na etiqueta. */
export function atraso(p: PastaOperacional, regra: Regra, agora = new Date(), feriados?: ReadonlySet<string>): { motivo: "sla" | "dias"; dias: number } | null {
  const naEtapa = diasUteisEntre(p.etapaDesde, agora, feriados);
  const sla = slaDaRegra(regra);
  if (sla && naEtapa > sla) return { motivo: "sla", dias: naEtapa - sla };
  return alertaDeDias(p, regra) ? { motivo: "dias", dias: naEtapa } : null;
}

export type Situacao = "PENDENTE" | "ATRASADO" | "AGUARDANDO" | "CONCLUIDO";

export function situacaoDoCard(p: PastaOperacional, regra: Regra, agora = new Date(), feriados?: ReadonlySet<string>): Situacao {
  if (emEspera(p, agora)) return "AGUARDANDO";
  if (concluida(p)) return "CONCLUIDO";
  return atraso(p, regra, agora, feriados) ? "ATRASADO" : "PENDENTE";
}

export type Aba = "pendentes" | "atrasados" | "aguardando" | "concluidos" | "todos";

export const ABAS: { id: Aba; nome: string }[] = [
  { id: "pendentes", nome: "Pendentes" },
  { id: "atrasados", nome: "Atrasados / SLA Vencido" },
  { id: "aguardando", nome: "Aguardando Retorno" },
  { id: "concluidos", nome: "Concluídos / Já Feitos" },
  { id: "todos", nome: "Todos" },
];

/**
 * Atrasado é um recorte de Pendentes. Quem avançou há pouco está em Concluídos (a ação da etapa
 * anterior foi feita) e continua em Pendentes pela etapa nova.
 */
export function pertenceA(aba: Aba, situacao: Situacao, avancou: boolean): boolean {
  if (aba === "todos") return true;
  if (aba === "pendentes") return situacao === "PENDENTE" || situacao === "ATRASADO";
  if (aba === "atrasados") return situacao === "ATRASADO";
  if (aba === "aguardando") return situacao === "AGUARDANDO";
  return situacao === "CONCLUIDO" || avancou;
}
