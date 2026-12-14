// O que já foi feito e o que falta no checklist do card. Módulo puro: tela, servidor e testes.
import { documentosDaPasta } from "@/lib/kanban/documentos";
import type { PastaOperacional } from "@/lib/kanban/pastas";

export interface Separados {
  pendentes: string[];
  concluidos: string[];
}

export interface ChecklistDoCard {
  documentos: Separados;
  /** Tarefas da equipe: não entram mais no checklist, a lista vem sempre vazia. */
  passos: Separados;
}

const separar = (todos: string[], feitos: unknown): Separados => {
  const marcados = new Set(Array.isArray(feitos) ? feitos : []);
  return { pendentes: todos.filter((t) => !marcados.has(t)), concluidos: todos.filter((t) => marcados.has(t)) };
};

/**
 * O checklist da pasta. `tela` é o que a colaboradora está vendo marcado; sem ele, vale o que está
 * gravado. Só entram itens que a pasta realmente tem.
 */
export function checklistDoCard(pasta: PastaOperacional, tela?: { documentos?: { concluidos?: unknown } } | null): ChecklistDoCard {
  const documentos = documentosDaPasta(pasta);
  const baixados = new Set(pasta.checklist?.documentos ?? []);
  const daTela = tela?.documentos?.concluidos;
  const marcados = Array.isArray(daTela) ? daTela : documentos.filter((d) => baixados.has(d.id)).map((d) => d.texto);
  return {
    documentos: separar(
      documentos.map((d) => d.texto),
      // O que a fase da pasta já baixou vale mesmo que a tela não mande.
      [...marcados, ...documentos.filter((d) => d.baixadoAuto).map((d) => d.texto)]
    ),
    passos: { pendentes: [], concluidos: [] },
  };
}
