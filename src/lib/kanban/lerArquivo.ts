// Lê o .xlsx ou .csv no navegador: o arquivo em si não sai do computador, só as linhas reconhecidas.
import { lerMatriz, type Leitura } from "@/lib/kanban/planilha";

export async function lerArquivo(arquivo: Pick<File, "name" | "arrayBuffer">): Promise<Leitura> {
  const XLSX = await import("xlsx");
  const bytes = await arquivo.arrayBuffer();
  let livro;
  if (/\.csv$/i.test(arquivo.name)) {
    // CSV exportado pelo Excel costuma vir em Windows-1252.
    let texto: string;
    try {
      texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      texto = new TextDecoder("windows-1252").decode(bytes);
    }
    // raw: "0.80" e "05/12/2026" chegam como texto, sem conversão automática.
    livro = XLSX.read(texto.replace(/^﻿/, ""), { type: "string", raw: true });
  } else {
    livro = XLSX.read(bytes, { cellDates: true });
  }
  for (const aba of livro.SheetNames) {
    const leitura = lerMatriz(XLSX.utils.sheet_to_json<unknown[]>(livro.Sheets[aba], { header: 1, raw: true, defval: "" }));
    if (leitura) return leitura;
  }
  throw new Error("Não encontrei as colunas de Etapa/Fase e Cliente/Proponente nas primeiras linhas da planilha.");
}
