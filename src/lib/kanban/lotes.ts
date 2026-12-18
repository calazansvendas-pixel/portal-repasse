// Lotes de importação e a regra de "estado da pasta": a mesma conta serve para importar e para
// desfazer uma planilha. Módulo puro: usado pelo servidor, pela tela e pelos testes.
import type { Importacao, PastaOperacional } from "@/lib/kanban/pastas";
import type { LinhaImportada, ResumoDaAba } from "@/lib/kanban/planilha";

export const COLECAO_LOTES = "lotes_importacao";

export interface LoteImportacao {
  importId: string;
  nomeArquivo: string;
  dataHoraImportacao: string;
  importadoPorNome: string;
  totalLinhas: number;
  pastasCriadas: number;
  pastasAtualizadas: number;
  /** O que cada aba trouxe, com as vazias em 0. Ausente nos lotes anteriores à leitura de todas as abas. */
  abas?: ResumoDaAba[];
  /** Linhas aproveitadas somando as abas, antes de juntar a mesma pasta repetida. */
  linhasBrutas?: number;
  /** Pastas diferentes que o arquivo trouxe. */
  pastasUnicas?: number;
  /** Pastas que apareciam em mais de uma aba e viraram um só card. */
  repetidasEntreAbas?: number;
}

export interface ResumoExclusao {
  removidas: number;
  restauradas: number;
  /** Só existiam pelo lote, mas ficaram porque têm notas ou mensagens enviadas. */
  preservadas: number;
  /** Estavam aguardando e voltaram para a fila ativa. */
  retornadas: number;
  /** Marcadas para excluir, mas mantidas porque ganharam nota depois da conferência. */
  protegidas: number;
}

/** Card com nota que a exclusão de um lote alcança: o administrador escolhe o destino. */
export interface PastaComNotas {
  id: string;
  numero: string;
  cliente: string;
  etapa: string;
  notas: number;
  /** Etapa para a qual volta se for mantida; null = só existe por este lote. */
  etapaRestaurada: string | null;
}

/** Card com notas marcado para exclusão definitiva, com quantas notas o administrador viu. */
export interface Selecionada {
  id: string;
  notas: number;
}

/** O que as planilhas escrevem numa pasta. Checklist e documentos ficam de fora de propósito. */
export type EstadoPasta = LinhaImportada & { etapaDesde: string; atualizadoEm: string };

const CAMPOS = [
  "etapa", "numero", "cliente", "empreendimento", "unidade", "corretor", "praca", "observacao", "motivo",
  "financiamento", "renda", "avaliacao", "dataInclusao", "dataEtapa", "abasPresentes", "etapaDesde", "atualizadoEm",
] as const;

export const estadoDaPasta = (p: PastaOperacional | EstadoPasta): EstadoPasta =>
  Object.fromEntries(CAMPOS.filter((c) => p[c] !== undefined).map((c) => [c, p[c]])) as unknown as EstadoPasta;

/** O estado da pasta depois de uma linha de planilha (`antes` nulo = pasta nova). */
export function aplicarLinha(antes: EstadoPasta | null, linha: LinhaImportada, agora: string): EstadoPasta {
  // Meio-dia no Brasil: a data não muda de dia com o fuso.
  const daPlanilha = linha.dataEtapa ? `${linha.dataEtapa}T15:00:00.000Z` : null;
  if (!antes) {
    // Sem a data da etapa, a pasta recém-incluída (0.01) conta o prazo desde a inclusão.
    const etapaDesde = daPlanilha ?? (linha.etapa === "0.01" && linha.dataInclusao ? `${linha.dataInclusao}T15:00:00.000Z` : agora);
    return { ...linha, etapaDesde, atualizadoEm: agora };
  }
  // Célula vazia na planilha nova não apaga o que já se sabia (menos motivo e observação, que são os atuais).
  const preenchidos = Object.fromEntries(Object.entries(linha).filter(([, v]) => v !== "" && v !== null));
  return {
    ...antes,
    ...preenchidos,
    observacao: linha.observacao,
    motivo: linha.motivo,
    etapaDesde: daPlanilha ?? (antes.etapa !== linha.etapa ? agora : antes.etapaDesde),
    atualizadoEm: agora,
  };
}

export type Reversao =
  | { tipo: "remover" }
  | { tipo: "preservar" }
  | { tipo: "restaurar"; estado: EstadoPasta; historico: Importacao[]; criadoEm: string; importIdOrigem: string | null };

/** Como a pasta fica sem a planilha `importId`. null = a planilha não mexeu nela. */
export function reverterPasta(pasta: PastaOperacional, importId: string): Reversao | null {
  const historico = pasta.historicoImportacoes.filter((h) => h.importId !== importId);
  if (historico.length === pasta.historicoImportacoes.length) return null;
  // Card com nota de colaboradora só é apagado se o administrador o marcar (ver `excluirLote`); com
  // mensagem enviada, o histórico dela também fica.
  if (!historico.length) return { tipo: pasta.notasOperacionais?.length || pasta.mensagensEnviadas?.length || pasta.totalMensagensEnviadas ? "preservar" : "remover" };

  const emOrdem = [...historico].sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  // `estadoBase` é a foto de antes do primeiro lote, das pastas importadas antes de existirem lotes.
  const estado = emOrdem.reduce<EstadoPasta | null>(
    (antes, h) => (h.linha ? aplicarLinha(antes, h.linha, h.dataHora) : antes),
    // Se o lote excluído é o que trouxe as entradas antigas, a foto delas não vale mais.
    historico.some((h) => !h.linha) ? (pasta.estadoBase ?? null) : null
  );
  return {
    tipo: "restaurar",
    estado: estado ?? estadoDaPasta(pasta),
    historico,
    criadoEm: emOrdem[0].dataHora,
    importIdOrigem: pasta.importIdOrigem === importId ? (emOrdem[0].importId ?? null) : (pasta.importIdOrigem ?? null),
  };
}
