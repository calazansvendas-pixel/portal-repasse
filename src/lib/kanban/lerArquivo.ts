// Lê a planilha no navegador: o arquivo em si não sai do computador, só as linhas reconhecidas.
// O formato é decidido pelos primeiros bytes, não pela extensão: o ".xls" do CRM é texto.
import { lerMatriz, lerPlanilha, unificarLeitura, type Leitura } from "@/lib/kanban/planilha";

export const EXTENSOES_ACEITAS = [".xlsx", ".xls", ".csv", ".tsv"];
const SEM_COLUNAS = "Não encontrei as colunas de Etapa/Fase e Cliente/Proponente nas primeiras linhas da planilha.";

const comeca = (bytes: Uint8Array, ...magico: number[]) => magico.every((b, i) => bytes[i] === b);
/** .xlsx (ZIP) ou .xls binário do Excel (OLE2). */
const ehExcel = (bytes: Uint8Array) => comeca(bytes, 0x50, 0x4b, 0x03, 0x04) || comeca(bytes, 0xd0, 0xcf, 0x11, 0xe0);

/** UTF-8; se não for, Windows-1252, que é como o CRM e o Excel exportam os acentos. */
function decodificar(bytes: Uint8Array): string {
  if (comeca(bytes, 0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Separa o texto em linhas e células, todas como texto. Aceita quebra CR, LF ou CRLF. Aspas só
 * protegem a célula quando começam e terminam nela; soltas no meio de uma observação, são texto.
 */
export function lerDelimitado(texto: string, separador: string): string[][] {
  const celula = new RegExp(`(?:"((?:[^"]|"")*)"(?=[${separador}\\r\\n]|$)|([^${separador}\\r\\n]*))(${separador}|\\r\\n|\\r|\\n|$)`, "y");
  const linhas: string[][] = [];
  let linha: string[] = [];
  while (celula.lastIndex < texto.length || linha.length) {
    const [, entreAspas, solta, fim] = celula.exec(texto)!;
    linha.push(entreAspas === undefined ? solta : entreAspas.replace(/""/g, '"'));
    if (fim === separador) continue;
    // A sobra do separador no fim da linha viraria uma coluna sem título.
    while (linha.length && !linha[linha.length - 1].trim()) linha.pop();
    linhas.push(linha);
    linha = [];
  }
  return linhas;
}

/** O separador é o que faz o cabeçalho reconhecer mais colunas: tab, ponto e vírgula ou vírgula. */
function lerTexto(texto: string): Leitura | null {
  let melhor: Leitura | null = null;
  for (const separador of ["\t", ";", ","]) {
    const leitura = lerMatriz(lerDelimitado(texto, separador));
    if (leitura && leitura.reconhecidas.length > (melhor?.reconhecidas.length ?? 0)) melhor = leitura;
  }
  return melhor && unificarLeitura(melhor);
}

export async function lerArquivo(arquivo: Pick<File, "name" | "arrayBuffer">): Promise<Leitura> {
  // Vale o final do nome: "relatorio.xls.xlsx" é .xlsx.
  if (!EXTENSOES_ACEITAS.some((e) => arquivo.name.toLowerCase().endsWith(e))) {
    throw new Error(`Formato não aceito. Envie um arquivo ${EXTENSOES_ACEITAS.join(", ")}.`);
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const excel = ehExcel(bytes);
  const texto = excel ? "" : decodificar(bytes).replace(/^\uFEFF/, "");
  // Alguns sistemas salvam uma tabela HTML ou XML como .xls: essas continuam com o leitor de Excel.
  const marcacao = /^\s*</.test(texto);
  if (!excel && !marcacao) {
    const leitura = lerTexto(texto);
    if (leitura) return leitura;
    throw new Error(SEM_COLUNAS);
  }

  const XLSX = await import("xlsx");
  const livro = marcacao ? XLSX.read(texto, { type: "string", raw: true }) : XLSX.read(bytes, { type: "array", cellDates: true });
  // Todas as abas entram (inclusive as vazias, que aparecem com 0 linhas) e a mesma pasta em várias
  // abas vira uma só.
  const leitura = lerPlanilha(
    livro.SheetNames.map((nome) => ({ nome, matriz: XLSX.utils.sheet_to_json<unknown[]>(livro.Sheets[nome], { header: 1, raw: true, defval: "" }) }))
  );
  if (leitura) return leitura;
  throw new Error(SEM_COLUNAS);
}
