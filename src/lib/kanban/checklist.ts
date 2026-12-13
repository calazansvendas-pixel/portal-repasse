// O que já foi feito e o que falta no checklist do card. Módulo puro: tela, servidor e testes.
import { etapaDoCatalogo } from "@/lib/etapas/catalogo";
import { documentosDaPasta } from "@/lib/kanban/documentos";
import { chaveChecklist, type PastaOperacional } from "@/lib/kanban/pastas";

export interface Separados {
  pendentes: string[];
  concluidos: string[];
}

export interface ChecklistDoCard {
  documentos: Separados;
  /** Passos da etapa: tarefas da equipe. */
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
export function checklistDoCard(pasta: PastaOperacional, tela?: { documentos?: { concluidos?: unknown }; passos?: { concluidos?: unknown } } | null): ChecklistDoCard {
  const documentos = documentosDaPasta(pasta);
  const baixados = new Set(pasta.checklist?.documentos ?? []);
  return {
    documentos: separar(
      documentos.map((d) => d.texto),
      tela?.documentos?.concluidos ?? documentos.filter((d) => baixados.has(d.id)).map((d) => d.texto)
    ),
    passos: separar(etapaDoCatalogo(pasta.etapa)?.passos ?? [], tela?.passos?.concluidos ?? pasta.checklist?.[chaveChecklist(pasta.etapa)]),
  };
}
