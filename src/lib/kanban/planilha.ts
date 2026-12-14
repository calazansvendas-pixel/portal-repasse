// Transforma as linhas de uma planilha (Excel ou texto, já lidas como matriz) em pastas.
// Módulo puro: não depende da biblioteca de Excel.
import { CODIGO_DE_ETAPA, ETAPAS_26, etapaDaBase, etapaDoCatalogo } from "@/lib/etapas/catalogo";
import { normalize } from "@/lib/utils/texto";

export interface LinhaImportada {
  /** Código da etapa. */
  etapa: string;
  /** Só em etapa fora do catálogo base: o nome que veio na planilha. */
  etapaNome?: string;
  /** "Número" da pasta no portal: a identidade dela. "" quando a planilha não traz. */
  numero: string;
  cliente: string;
  empreendimento: string;
  /** Já com o bloco, quando houver. */
  unidade: string;
  /** Corretor e/ou imobiliária. */
  corretor: string;
  /** Só quando a planilha traz a coluna "Imobiliária". */
  imobiliaria?: string;
  /** Praça ou loja, como veio. */
  praca: string;
  observacao: string;
  motivo: string;
  financiamento: string;
  renda: number | null;
  avaliacao: number | null;
  /** Quando a pasta foi incluída (AAAA-MM-DD): conta o alerta dos 25 dias. */
  dataInclusao: string | null;
  /** Quando entrou na etapa atual (AAAA-MM-DD): conta o SLA. */
  dataEtapa: string | null;
}

export interface Leitura {
  linhas: LinhaImportada[];
  /** Linhas com conteúdo que ficaram de fora, com o motivo. */
  ignoradas: { linha: number; motivo: string }[];
  /** Colunas usadas: o campo do portal e o título que veio na planilha. */
  reconhecidas: { campo: string; titulo: string }[];
  /** Colunas opcionais que não foram encontradas. */
  ausentes: string[];
}

type Coluna =
  | "numero"
  | "etapa"
  | "cliente"
  | "empreendimento"
  | "bloco"
  | "unidade"
  | "corretor"
  | "imobiliaria"
  | "praca"
  | "dataEtapa"
  | "inclusao"
  | "financiamento"
  | "renda"
  | "avaliacao"
  | "motivo"
  | "observacao";

/** Títulos do relatório do portal (e sinônimos diretos), já normalizados e em ordem de preferência. */
const EXATOS: Record<Coluna, string[]> = {
  numero: ["numero"],
  etapa: ["etapa do processo", "etapa", "etapa/fase"],
  cliente: ["1o proponente", "cliente/proponente", "cliente", "proponente"],
  empreendimento: ["empreendimento", "empreendimento/produto", "produto"],
  bloco: ["bloco"],
  unidade: ["unidade"],
  corretor: ["responsaveis pela pasta", "corretor/imobiliaria", "corretor"],
  imobiliaria: ["imobiliaria"],
  praca: ["cidade do empreendimento", "praca/loja", "praca", "loja"],
  dataEtapa: ["dt. inclusao etapa"],
  inclusao: ["data inclusao", "dt. inclusao"],
  financiamento: ["financiamento negociado", "financiamento"],
  renda: ["renda familiar", "renda"],
  avaliacao: ["avaliacao", "valor de avaliacao"],
  motivo: ["motivo"],
  observacao: ["observacao"],
};

const tem = (h: string, ...termos: string[]) => termos.some((t) => h.includes(t));

/**
 * Para planilhas montadas à mão, com o título um pouco diferente. A etapa fica de fora de propósito:
 * o relatório do portal tem "Fase", "Grupo de etapa" e "Etapa vistoria atual", que são outra coisa.
 */
const APROXIMADOS: Partial<Record<Coluna, (h: string) => boolean>> = {
  inclusao: (h) => tem(h, "inclus") && !tem(h, "etapa"),
  observacao: (h) => tem(h, "observ"),
  renda: (h) => tem(h, "renda"),
  avaliacao: (h) => tem(h, "avaliac") && !tem(h, "data", "dt"),
  cliente: (h) => tem(h, "cliente", "proponente") && !tem(h, "cpf", "cnpj", "telefone", "e-mail", "email", "2"),
  empreendimento: (h) => tem(h, "empreendimento", "produto") && !tem(h, "cidade"),
  unidade: (h) => tem(h, "unidade", "apartamento"),
  corretor: (h) => tem(h, "corretor"),
  imobiliaria: (h) => tem(h, "imobiliaria"),
  praca: (h) => tem(h, "praca", "loja"),
  financiamento: (h) => tem(h, "financiamento", "modalidade"),
};

const NOMES: Record<Coluna, string> = {
  numero: "Número",
  etapa: "Etapa do processo",
  cliente: "Cliente (1º Proponente)",
  empreendimento: "Empreendimento",
  bloco: "Bloco",
  unidade: "Unidade",
  corretor: "Corretor/Imobiliária",
  imobiliaria: "Imobiliária",
  praca: "Praça",
  dataEtapa: "Dt. inclusão etapa",
  inclusao: "Data Inclusão",
  financiamento: "Financiamento",
  renda: "Renda",
  avaliacao: "Avaliação",
  motivo: "Motivo",
  observacao: "Observação",
};

/** Avisadas quando faltam (Etapa e Cliente são obrigatórias; as demais são extras). */
const OPCIONAIS: Coluna[] = ["numero", "empreendimento", "unidade", "corretor", "praca", "dataEtapa", "inclusao", "financiamento", "renda", "observacao"];

/** Tira o que não se vê: espaço sem quebra (também escrito "&nbsp;") e caracteres de largura zero. */
const visivel = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/&nbsp;|\u00a0/gi, " ").replace(/[\u200b-\u200d\u2060\ufeff]/g, ""));
const texto = (v: unknown) => visivel(v).replace(/\s+/g, " ").trim();
/** Observação mantém as quebras de linha. */
const paragrafo = (v: unknown) => visivel(v).replace(/\r\n?/g, "\n").trim();
/** NFKD: "1º" vira "1o". */
const titulo = (v: unknown) => normalize(texto(v).normalize("NFKD"));

/** "3.07 - Fluxo…", "3,07", 0.8 (número do Excel) ou o nome da etapa → código; "" = não reconhecida. */
export function codigoDaCelula(v: unknown): string {
  const s = texto(v);
  const m = s.match(/^(\d)\s*[.,]\s*(\d{1,3})(?!\d)/);
  if (m) {
    // O Excel guarda 0.80 e 3.10 como 0.8 e 3.1.
    const codigo = `${m[1]}.${m[2].padEnd(2, "0")}`;
    return etapaDoCatalogo(codigo) ? codigo : "";
  }
  const nome = normalize(s);
  return ETAPAS_26.find((x) => normalize(x.nome) === nome)?.codigo ?? "";
}

/**
 * A etapa de uma linha. Além das conhecidas, aceita qualquer "<código> - <descrição>": a importação
 * cria a etapa. Código sem descrição e desconhecido continua de fora (null).
 */
export function etapaDaCelula(v: unknown): { etapa: string; etapaNome?: string } | null {
  const conhecida = codigoDaCelula(v);
  if (conhecida) return etapaDaBase(conhecida) ? { etapa: conhecida } : { etapa: conhecida, etapaNome: etapaDoCatalogo(conhecida)!.nome };
  const m = texto(v).match(/^(\d{1,2})\s*[.,]\s*(\d{2,3})\s*[-–—:]\s*(\p{L}.*)$/u);
  return m ? { etapa: `${Number(m[1])}.${m[2]}`, etapaNome: m[3].trim().slice(0, 120) } : null;
}

/** "R$ 6.500,00", "6500.50" ou número. */
export function lerValor(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  let s = texto(v).replace(/[^\d.,]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  // Sem vírgula, ponto seguido de três dígitos é milhar.
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Valor em dinheiro sempre como "180.000,00", venha como número (.xlsx) ou texto (.xls do CRM). */
function lerFinanciamento(v: unknown): string {
  const s = texto(v);
  const valor = typeof v === "number" || /^\d[\d.,]*$/.test(s) ? lerValor(v) : null;
  return valor === null ? s : valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Data do Excel, "dd/mm/aaaa" ou "aaaa-mm-dd" → "aaaa-mm-dd". */
export function lerData(v: unknown): string | null {
  const dois = (n: number) => String(n).padStart(2, "0");
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    // A leitura do Excel pode vir segundos antes da meia-noite: um minuto de folga resolve.
    const d = new Date(v.getTime() + 60_000);
    return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  }
  const s = texto(v);
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?!\d)/);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const [ano, mes, dia] = br ? [Number(br[3].length === 2 ? `20${br[3]}` : br[3]), Number(br[2]), Number(br[1])] : iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [0, 0, 0];
  return ano && mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? `${ano}-${dois(mes)}-${dois(dia)}` : null;
}

function mapearColunas(cabecalho: unknown[]): Partial<Record<Coluna, number>> {
  const nomes = cabecalho.map(titulo);
  const usadas = new Set<number>();
  const mapa: Partial<Record<Coluna, number>> = {};
  const usar = (coluna: Coluna, i: number) => {
    if (i < 0 || mapa[coluna] !== undefined) return;
    mapa[coluna] = i;
    usadas.add(i);
  };
  const colunas = Object.keys(EXATOS) as Coluna[];
  // Cada coluna da planilha serve a um campo só; o título exato sempre vence o aproximado.
  for (const coluna of colunas) {
    for (const exato of EXATOS[coluna]) usar(coluna, nomes.findIndex((h, j) => h === exato && !usadas.has(j)));
  }
  for (const coluna of colunas) {
    const serve = APROXIMADOS[coluna];
    if (serve) usar(coluna, nomes.findIndex((h, j) => !!h && !usadas.has(j) && serve(h)));
  }
  return mapa;
}

/** null = a matriz não tem um cabeçalho com Etapa e Cliente nas primeiras linhas. */
export function lerMatriz(matriz: unknown[][]): Leitura | null {
  let inicio = -1;
  let mapa: Partial<Record<Coluna, number>> = {};
  for (let i = 0; i < Math.min(matriz.length, 15); i++) {
    const tentativa = mapearColunas(matriz[i] ?? []);
    if (tentativa.etapa !== undefined && tentativa.cliente !== undefined) {
      inicio = i;
      mapa = tentativa;
      break;
    }
  }
  if (inicio < 0) return null;

  const linhas: LinhaImportada[] = [];
  const ignoradas: Leitura["ignoradas"] = [];
  for (let i = inicio + 1; i < matriz.length; i++) {
    const linha = matriz[i] ?? [];
    if (linha.every((c) => !texto(c))) continue;
    const valor = (c: Coluna) => (mapa[c] === undefined ? "" : linha[mapa[c]!]);
    const cliente = texto(valor("cliente"));
    const etapa = etapaDaCelula(valor("etapa"));
    if (!cliente) ignoradas.push({ linha: i + 1, motivo: "sem nome do cliente" });
    else if (!etapa) ignoradas.push({ linha: i + 1, motivo: `etapa não reconhecida: "${texto(valor("etapa")) || "vazia"}"` });
    else {
      const bloco = texto(valor("bloco"));
      const unidade = texto(valor("unidade"));
      linhas.push({
        ...etapa,
        numero: texto(valor("numero")),
        cliente,
        empreendimento: texto(valor("empreendimento")),
        unidade: [bloco && (/bloco|torre|quadra/i.test(bloco) ? bloco : `Bloco ${bloco}`), unidade].filter(Boolean).join(" - "),
        corretor: [...new Set([texto(valor("corretor")), texto(valor("imobiliaria"))].filter(Boolean))].join(" · "),
        ...(texto(valor("imobiliaria")) ? { imobiliaria: texto(valor("imobiliaria")) } : {}),
        praca: texto(valor("praca")),
        observacao: paragrafo(valor("observacao")),
        motivo: texto(valor("motivo")),
        financiamento: lerFinanciamento(valor("financiamento")),
        renda: lerValor(valor("renda")),
        avaliacao: lerValor(valor("avaliacao")),
        dataInclusao: lerData(valor("inclusao")),
        dataEtapa: lerData(valor("dataEtapa")),
      });
    }
  }
  const reconhecidas = (Object.keys(EXATOS) as Coluna[]).filter((c) => mapa[c] !== undefined).map((c) => ({ campo: NOMES[c], titulo: texto(matriz[inicio][mapa[c]!]) }));
  const ausentes = OPCIONAIS.filter((c) => mapa[c] === undefined && !(c === "corretor" && mapa.imobiliaria !== undefined)).map((c) => NOMES[c]);
  return { linhas, ignoradas, reconhecidas, ausentes };
}

/** Confere o que chegou do navegador; null = linha inválida. */
export function limparLinha(bruto: unknown): LinhaImportada | null {
  const d = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const curto = (v: unknown, max = 160) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const etapa = curto(d.etapa, 10);
  const cliente = curto(d.cliente);
  const etapaNome = curto(d.etapaNome, 120).replace(/\s+/g, " ");
  if (!cliente || !(etapaDoCatalogo(etapa) || (CODIGO_DE_ETAPA.test(etapa) && etapaNome))) return null;
  return {
    etapa,
    ...(etapaNome && !etapaDaBase(etapa) ? { etapaNome } : {}),
    numero: curto(d.numero, 60),
    cliente,
    empreendimento: curto(d.empreendimento),
    unidade: curto(d.unidade, 80),
    corretor: curto(d.corretor),
    praca: curto(d.praca, 60),
    observacao: curto(d.observacao, 2000),
    motivo: curto(d.motivo, 500),
    financiamento: curto(d.financiamento, 60),
    renda: numero(d.renda),
    avaliacao: numero(d.avaliacao),
    dataInclusao: lerData(curto(d.dataInclusao, 10)),
    dataEtapa: lerData(curto(d.dataEtapa, 10)),
  };
}
