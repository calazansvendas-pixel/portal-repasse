// Notas da colaboradora e o status "Aguardando". Módulo puro: usado pela tela, servidor e testes.
import { slaDaRegra, type Regra } from "@/lib/etapas/regras";
import { somarDiasUteis } from "@/lib/kanban/diasUteis";
import type { PastaOperacional } from "@/lib/kanban/pastas";
import type { LinhaImportada } from "@/lib/kanban/planilha";

export interface NotaOperacional {
  id: string;
  texto: string;
  autorUid: string;
  autorNome: string;
  etapaCodigo: string;
  /** Hora do servidor. */
  criadoEm: string;
}

export type StatusOperacional = "ATIVO" | "AGUARDANDO";
export type MotivoRetorno = "PRAZO_VENCIDO" | "ETAPA_ALTERADA" | "OBSERVACAO_ALTERADA" | "LOTE_EXCLUIDO" | "LOTE_AUMENTOU" | "DIAS_NA_ETAPA" | "MANUAL";

export const ROTULO_RETORNO: Record<MotivoRetorno, string> = {
  PRAZO_VENCIDO: "Voltou: prazo de espera vencido",
  ETAPA_ALTERADA: "Voltou: mudou de etapa",
  OBSERVACAO_ALTERADA: "Voltou: observação nova",
  LOTE_EXCLUIDO: "Voltou: planilha excluída",
  LOTE_AUMENTOU: "Voltou: entraram pastas no lote",
  DIAS_NA_ETAPA: "Voltou: dias parados na etapa",
  MANUAL: "Retomada manualmente",
};

/** Prazo, em dias úteis, das etapas que não têm SLA próprio. */
export const PRAZO_SEM_SLA_DIAS = 5;

/** O prazo é gravado no card: feriado cadastrado depois não o muda. */
export function prazoDeEspera(etapa: string, agora: string, feriados?: ReadonlySet<string>, regra?: Pick<Regra, "codigo" | "slaDiasUteis">): { dias: number; prazoEm: string } {
  const dias = slaDaRegra(regra ?? { codigo: etapa }) || PRAZO_SEM_SLA_DIAS;
  return { dias, prazoEm: somarDiasUteis(agora, dias, feriados) };
}

type ComEspera = Pick<PastaOperacional, "statusOperacional" | "aguardandoPrazoEm">;

export const esperaVencida = (p: ComEspera, agora = new Date()) =>
  p.statusOperacional === "AGUARDANDO" && !!p.aguardandoPrazoEm && new Date(p.aguardandoPrazoEm) <= agora;

/** Fora da fila ativa: aguardando e ainda dentro do prazo. */
export const emEspera = (p: ComEspera, agora = new Date()) => p.statusOperacional === "AGUARDANDO" && !esperaVencida(p, agora);

const texto = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

/** Por que uma importação devolve a pasta à fila. null = continua aguardando. */
export function motivoDoRetorno(
  antes: PastaOperacional,
  linha: Pick<LinhaImportada, "etapa" | "observacao" | "motivo">,
  agora: string
): MotivoRetorno | null {
  if (antes.statusOperacional !== "AGUARDANDO") return null;
  if (antes.etapa !== linha.etapa) return "ETAPA_ALTERADA";
  if (texto(antes.observacao) !== texto(linha.observacao) || texto(antes.motivo) !== texto(linha.motivo)) return "OBSERVACAO_ALTERADA";
  return esperaVencida(antes, new Date(agora)) ? "PRAZO_VENCIDO" : null;
}
