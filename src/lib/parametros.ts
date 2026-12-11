// Parâmetros financeiros e comerciais editáveis no Painel do Administrador. Ficam em
// configuracoes/parametrosComerciais (as regras atuais já cobrem: leitura para usuário ativo,
// escrita com "Editar Parâmetros"). Módulo puro.

export const DOC_PARAMETROS = "parametrosComerciais";

export const PARAMETROS_PADRAO = {
  taxaAssinaturaMCMV: 650,
  taxaAssinaturaSBPE: 2000,
  prazoDepositoCaixaDias: 5,
  percentualDemandaMinima: 30,
  alertaRegra30Dias: 25,
  permanenciaConcluidoDias: 2,
  salarioMinimoVigente: 1621,
  faixa3RendaMin: 5000,
  faixa3RendaMax: 9600,
  faixa3TetoImovel: 400000,
  subsidioFaixa2Maximo: 20000,
};

export type Parametros = typeof PARAMETROS_PADRAO;
export type ChaveParametro = keyof Parametros;

export const ROTULOS_PARAMETROS: Record<ChaveParametro, string> = {
  taxaAssinaturaMCMV: "Taxa de assinatura Caixa — MCMV (R$)",
  taxaAssinaturaSBPE: "Taxa de assinatura Caixa — SBPE (R$)",
  prazoDepositoCaixaDias: "Prazo de depósito na Caixa (dias)",
  percentualDemandaMinima: "Demanda mínima (%)",
  alertaRegra30Dias: "Alerta preventivo da regra de 30 dias (aos X dias)",
  permanenciaConcluidoDias: "Permanência de card concluído (dias)",
  salarioMinimoVigente: "Salário mínimo vigente (R$)",
  faixa3RendaMin: "Faixa 3 — renda mínima (R$)",
  faixa3RendaMax: "Faixa 3 — renda máxima (R$)",
  faixa3TetoImovel: "Faixa 3 — teto do imóvel (R$)",
  subsidioFaixa2Maximo: "Subsídio máximo da Faixa 2 (R$)",
};

/** Completa com o padrão e ignora o que não for número válido. */
export function lerParametros(bruto: unknown): Parametros {
  const saida = { ...PARAMETROS_PADRAO };
  const dados = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  for (const chave of Object.keys(PARAMETROS_PADRAO) as ChaveParametro[]) {
    const v = dados[chave];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) saida[chave] = v;
  }
  return saida;
}

export const reais = (v: number) => `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`;
