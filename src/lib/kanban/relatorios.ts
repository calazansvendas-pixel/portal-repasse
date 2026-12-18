// Relatório comparativo entre abas e entre lotes de importação.
// Módulo puro: o servidor monta as pastas e os lotes; as contas ficam aqui, para a tela refazê-las ao
// trocar de lote e para os testes.
import { CODIGO_DE_ETAPA } from "@/lib/etapas/catalogo";
import type { ResumoDaAba } from "@/lib/kanban/planilha";

/** Por onde uma pasta passou em cada planilha que a trouxe. */
export interface EntradaDoLote {
  importId: string;
  etapa: string;
  /** Abas em que ela estava naquele arquivo. Vazio em CSV e nos lotes anteriores à leitura das abas. */
  abas: string[];
}

export interface PastaDoRelatorio {
  id: string;
  numero: string;
  cliente: string;
  empreendimento: string;
  /** Praça já resolvida (empreendimento, catálogo e planilha). */
  praca: string;
  responsavel: string;
  /** Etapa em que a pasta está hoje. */
  etapa: string;
  /** Abas da última planilha que a trouxe. */
  abasPresentes: string[];
  entradas: EntradaDoLote[];
}

export interface LoteDoRelatorio {
  importId: string;
  nomeArquivo: string;
  dataHoraImportacao: string;
  totalLinhas: number;
  abas?: ResumoDaAba[];
  linhasBrutas?: number;
  pastasUnicas?: number;
  repetidasEntreAbas?: number;
}

const SEM = "(sem informação)";
const comoCodigo = (aba: string) => (CODIGO_DE_ETAPA.test(aba.trim()) ? aba.trim() : null);

/** Código de etapa antes de texto ("0.99" antes de "10.01"), depois o resto em ordem alfabética. */
const porAba = (a: string, b: string) => {
  const [x, y] = [comoCodigo(a), comoCodigo(b)];
  if (x && y) return x.localeCompare(y, "pt-BR", { numeric: true });
  return x ? -1 : y ? 1 : a.localeCompare(b, "pt-BR");
};

export interface LinhaDoResumoPorAba {
  aba: string;
  /** Linhas que a aba trouxe no arquivo; null quando o lote não registrou (importado antes das abas). */
  linhas: number | null;
  /** Pastas diferentes que apareceram nela. */
  pastas: number;
  /** Dessas, as que ainda estão na etapa da aba (só quando o nome da aba é um código de etapa). */
  permanecem: number | null;
  /** Dessas, as que hoje estão em outra etapa. */
  jaEmOutra: number | null;
}

/** Uma linha por aba do lote, na ordem das etapas, com as abas vazias em 0. */
export function resumoPorAba(lote: LoteDoRelatorio | undefined, pastas: PastaDoRelatorio[]): LinhaDoResumoPorAba[] {
  if (!lote) return [];
  const porNome = new Map<string, PastaDoRelatorio[]>();
  for (const p of pastas) {
    const entrada = p.entradas.find((e) => e.importId === lote.importId);
    for (const aba of new Set(entrada?.abas ?? [])) porNome.set(aba, [...(porNome.get(aba) ?? []), p]);
  }
  const linhas = new Map((lote.abas ?? []).map((a) => [a.nome, a.linhas]));
  const nomes = new Set([...linhas.keys(), ...porNome.keys()]);
  return [...nomes].sort(porAba).map((aba) => {
    const dela = porNome.get(aba) ?? [];
    const codigo = comoCodigo(aba);
    const permanecem = codigo ? dela.filter((p) => p.etapa === codigo).length : null;
    return { aba, linhas: linhas.get(aba) ?? null, pastas: dela.length, permanecem, jaEmOutra: permanecem === null ? null : dela.length - permanecem };
  });
}

export interface PastaEmVariasAbas {
  id: string;
  numero: string;
  cliente: string;
  praca: string;
  empreendimento: string;
  responsavel: string;
  abas: string[];
  etapaAtual: string;
}

/** Pastas que a última planilha trouxe em mais de uma aba. */
export function pastasEmVariasAbas(pastas: PastaDoRelatorio[]): PastaEmVariasAbas[] {
  return pastas
    .filter((p) => p.abasPresentes.length > 1)
    .map((p) => ({
      id: p.id,
      numero: p.numero,
      cliente: p.cliente,
      praca: p.praca,
      empreendimento: p.empreendimento,
      responsavel: p.responsavel,
      abas: [...p.abasPresentes].sort(porAba),
      etapaAtual: p.etapa,
    }))
    .sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

export interface Filtros {
  aba?: string;
  praca?: string;
  responsavel?: string;
}

/** Filtra a tabela de pastas em várias abas; filtro vazio não restringe. */
export const filtrarPastas = (lista: PastaEmVariasAbas[], { aba, praca, responsavel }: Filtros) =>
  lista.filter((p) => (!aba || p.abas.includes(aba)) && (!praca || p.praca === praca) && (!responsavel || p.responsavel === responsavel));

export interface ContagemPor {
  chave: string;
  total: number;
}

export interface DistribuicaoUnica {
  /** Pastas únicas: cada uma conta uma vez, mesmo tendo aparecido em várias abas. */
  total: number;
  porEtapa: ContagemPor[];
  porCidade: ContagemPor[];
  porResponsavel: ContagemPor[];
}

function contar(valores: string[], ordem: (a: ContagemPor, b: ContagemPor) => number): ContagemPor[] {
  const mapa = new Map<string, number>();
  for (const v of valores) mapa.set(v, (mapa.get(v) ?? 0) + 1);
  return [...mapa].map(([chave, total]) => ({ chave, total })).sort(ordem);
}

const maisPrimeiro = (a: ContagemPor, b: ContagemPor) => b.total - a.total || a.chave.localeCompare(b.chave, "pt-BR");

export function distribuicaoUnica(pastas: PastaDoRelatorio[]): DistribuicaoUnica {
  return {
    total: pastas.length,
    porEtapa: contar(pastas.map((p) => p.etapa), (a, b) => a.chave.localeCompare(b.chave, "pt-BR", { numeric: true })),
    porCidade: contar(pastas.map((p) => p.praca.trim() || SEM), maisPrimeiro),
    porResponsavel: contar(pastas.map((p) => p.responsavel.trim() || SEM), maisPrimeiro),
  };
}

export interface MovimentoDaPasta {
  id: string;
  numero: string;
  cliente: string;
  de: string | null;
  para: string | null;
}

export interface ComparativoDeLotes {
  /** Pastas que estão na planilha nova e não estavam na anterior. */
  novas: MovimentoDaPasta[];
  /** Estavam nas duas, em etapas diferentes. */
  mudaramDeEtapa: MovimentoDaPasta[];
  /** Estavam na anterior e não vieram na nova. */
  sairam: MovimentoDaPasta[];
  /** Estavam nas duas, na mesma etapa. */
  mantidas: number;
}

/** Compara duas planilhas pela etapa que cada uma trouxe para cada pasta. */
export function compararLotes(pastas: PastaDoRelatorio[], anterior: string, nova: string): ComparativoDeLotes {
  const resultado: ComparativoDeLotes = { novas: [], mudaramDeEtapa: [], sairam: [], mantidas: 0 };
  for (const p of pastas) {
    const antes = p.entradas.find((e) => e.importId === anterior)?.etapa ?? null;
    const depois = p.entradas.find((e) => e.importId === nova)?.etapa ?? null;
    const base = { id: p.id, numero: p.numero, cliente: p.cliente, de: antes, para: depois };
    if (antes === null && depois !== null) resultado.novas.push(base);
    else if (antes !== null && depois === null) resultado.sairam.push(base);
    else if (antes !== null && depois !== null) {
      if (antes === depois) resultado.mantidas++;
      else resultado.mudaramDeEtapa.push(base);
    }
  }
  const porCliente = (a: MovimentoDaPasta, b: MovimentoDaPasta) => a.cliente.localeCompare(b.cliente, "pt-BR");
  resultado.novas.sort(porCliente);
  resultado.mudaramDeEtapa.sort(porCliente);
  resultado.sairam.sort(porCliente);
  return resultado;
}
