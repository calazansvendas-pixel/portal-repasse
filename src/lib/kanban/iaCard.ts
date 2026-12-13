// Quando vale gastar uma chamada de IA num card, e quando o que ela escreveu continua valendo.
// Módulo puro: usado pela tela, pelo servidor e pelos testes.
import { modosDaEtapa } from "@/lib/etapas/mensagens";
import { exigenciasDaObservacao } from "@/lib/kanban/exigencias";
import { normalize } from "@/lib/utils/texto";

/** Arquivada, cancelada ou concluída: não há ação da equipe nem cobrança. */
export const ETAPAS_ENCERRADAS = ["0.15", "3.99", "9.09"];

/** Depois de tantas falhas, o card só volta à IA numa próxima importação. */
export const TENTATIVAS_IA = 3;

/** "Ação a seguir" cabe em poucas linhas. */
export const LINHAS_DA_ACAO = 3;

// Frases que servem para qualquer card e, por isso, não dizem nada sobre este.
const FRASE_GENERICA =
  /cobrar (do |ao |o )?(corretor )?(os |dos )?documentos (pendentes|listados)|acompanhar o (envio|retorno)\b.*conferencia|concluir a conferencia inicial|orientar.*\bvirar a pasta|virar a pasta.*\bapos (a )?(inclusao|insercao|anexacao|envio) dos? (arquivos?|documentos?)/;

export const fraseGenerica = (frase: string) => FRASE_GENERICA.test(normalize(frase));

export interface IaMeta {
  /** Conteúdo da planilha (etapa, observação e motivo) a que o texto responde. */
  hash: string;
  /** O que foi enviado: pendências, notas, observação, situação e telefone. */
  estado: string;
  modo: string;
  falouPorTelefone: boolean;
  geradaEm: string;
  resumo: string[];
}

export interface IaPendente {
  hash: string;
  /** Lote que pediu o processamento. */
  importId: string;
  tentativas: number;
  /** Enquanto não vence, outra tela não processa o mesmo card. */
  reservadoAte?: string;
}

/** FNV-1a: só para comparar textos, e precisa rodar no navegador e no servidor. */
function hashTexto(texto: string): string {
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}

interface Conteudo {
  etapa: string;
  observacao: string;
  motivo?: string;
}

const enxuto = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

export const hashConteudo = (p: Conteudo) => hashTexto(JSON.stringify([p.etapa, enxuto(p.observacao), enxuto(p.motivo)]));

export const estadoDoPrompt = (e: {
  documentos: string[];
  passos: string[];
  notas: string[];
  observacao: string;
  motivo?: string;
  modo: string;
  falouPorTelefone: boolean;
  regra?: string;
  trajetoria?: string[];
}) =>
  hashTexto(
    JSON.stringify([
      [...e.documentos].sort(),
      [...e.passos].sort(),
      [...e.notas].sort(),
      enxuto(e.observacao),
      enxuto(e.motivo),
      e.modo,
      e.falouPorTelefone,
      enxuto(e.regra),
      e.trajetoria ?? [],
    ])
  );

export type DecisaoIA = "processar" | "repetido" | "aguardando" | "encerrada";

/** `antes` é o card como estava; `depois`, o que a planilha traz. */
export function decidirIA(
  antes: (Conteudo & { iaMeta?: IaMeta; iaPendente?: IaPendente; iaFalhou?: string }) | null,
  depois: Conteudo,
  continuaAguardando = false
): DecisaoIA {
  if (ETAPAS_ENCERRADAS.includes(depois.etapa)) return "encerrada";
  if (continuaAguardando) return "aguardando";
  if (!antes) return "processar";
  const hash = hashConteudo(depois);
  if (antes.iaMeta?.hash === hash) return "repetido";
  if (hashConteudo(antes) !== hash) return "processar";
  // Mesmo conteúdo de um pedido que ainda não deu certo.
  return antes.iaPendente?.hash === hash || antes.iaFalhou === hash ? "processar" : "repetido";
}

/** A situação escolhida sozinha: na 3.07, "ajuste" quando a observação pede alguma coisa. */
export function modoAutomatico(p: Conteudo): string {
  const modos = modosDaEtapa(p.etapa);
  if (p.etapa === "3.07" && exigenciasDaObservacao([p.motivo ?? "", p.observacao], { pendentes: [], concluidos: [] }).itens.length) return "ajuste";
  return modos[0].id;
}

export interface SituacaoDaEntrada {
  /** "retornou": já esteve nesta etapa ou veio de uma mais adiantada. */
  tipo: "entrada_nova" | "em_andamento" | "avancou" | "retornou";
  etapaAnterior: string | null;
  /** As etapas por onde passou, em ordem, sem repetir a consecutiva. */
  trajetoria: string[];
}

export function situacaoDaEntrada(p: {
  etapa: string;
  historicoImportacoes: { dataHora: string; etapa: string; observacao: string }[];
  notasOperacionais?: unknown[];
}): SituacaoDaEntrada {
  const historico = [...p.historicoImportacoes].sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  const trajetoria = [...historico.map((h) => h.etapa), p.etapa].filter((e, i, todas) => e !== todas[i - 1]);
  const anteriores = trajetoria.slice(0, -1);
  const etapaAnterior = anteriores[anteriores.length - 1] ?? null;
  // Importar a mesma linha de novo não é movimentação.
  const mexida = new Set(historico.map((h) => enxuto(h.observacao))).size > 1 || !!p.notasOperacionais?.length;
  const tipo = !etapaAnterior
    ? mexida
      ? "em_andamento"
      : "entrada_nova"
    : anteriores.includes(p.etapa) || p.etapa < etapaAnterior
      ? "retornou"
      : "avancou";
  return { tipo, etapaAnterior, trajetoria };
}
