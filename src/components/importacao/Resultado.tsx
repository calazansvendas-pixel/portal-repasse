"use client";

import Link from "next/link";
import { CheckCircle2, KanbanSquare } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { Numeros } from "@/components/importacao/Numeros";
import type { ResumoImportacao } from "@/lib/server/pastas";

/** O que foi gravado, com o atalho para o quadro. */
export function Resultado({ resumo, onOutra }: { resumo: ResumoImportacao; onOutra: () => void }) {
  return (
    <section className="surface-card overflow-hidden" role="status">
      <h2 className="card-header section-label">Importação concluída</h2>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-status-success">
          <CheckCircle2 size={18} className="shrink-0" /> Planilha gravada. O histórico anterior das pastas foi mantido.
        </p>
        <Numeros
          itens={[
            ["Cards criados", resumo.novas],
            ["Cards atualizados", resumo.atualizadas],
            ["Mudaram de etapa", resumo.mudaramDeEtapa],
            ["Mesma etapa", resumo.atualizadas - resumo.mudaramDeEtapa],
          ]}
        />
        <Numeros
          itens={[
            ["Abas lidas", resumo.abasLidas || 1],
            ["Linhas brutas", resumo.linhasBrutas],
            ["Pastas únicas consolidadas", resumo.pastasUnicas],
            ["Repetidas entre abas, unificadas", resumo.repetidasEntreAbas],
          ]}
        />
        <p className="text-xs text-ink-secondary dark:text-white/70">
          {resumo.regrasSugeridas.length
            ? `Política oficial gravada no Painel das 26 Etapas para: ${resumo.regrasSugeridas.join(", ")}.`
            : "Nenhuma regra nova no Painel das 26 Etapas: as etapas desta planilha já tinham regra salva."}
        </p>
      </div>
      <footer className="card-footer flex flex-wrap items-center justify-end gap-2">
        <Botao tom="editar" onClick={onOutra}>
          Importar outra planilha
        </Botao>
        <Link href="/fila-kanban" className="btn-primary inline-flex items-center gap-2">
          <KanbanSquare size={16} /> Abrir Fila Kanban
        </Link>
      </footer>
    </section>
  );
}
