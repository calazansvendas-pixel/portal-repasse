"use client";

import { useState } from "react";
import { FileUp } from "lucide-react";
import { EXTENSOES_ACEITAS } from "@/lib/kanban/lerArquivo";
import { cn } from "@/lib/utils/cn";

/** Área para clicar ou arrastar a planilha. */
export function ZonaDeArquivo({ lendo, onArquivo }: { lendo: boolean; onArquivo: (arquivo: File) => void }) {
  const [arrastando, setArrastando] = useState(false);

  return (
    <section className="surface-card p-4 sm:p-5">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          const arquivo = e.dataTransfer.files[0];
          if (arquivo && !lendo) onArquivo(arquivo);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-3 rounded-[12px] border-2 border-dashed border-morar-primary/40 px-4 py-10 text-center transition-colors focus-within:ring-2 focus-within:ring-morar-primary hover:bg-morar-soft dark:hover:bg-white/5",
          arrastando && "border-morar-primary bg-morar-soft dark:bg-white/5",
          lendo && "pointer-events-none opacity-60"
        )}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-morar-tint text-morar-primary dark:bg-white/10 dark:text-brand-300">
          <FileUp size={24} strokeWidth={1.75} />
        </span>
        <span className="text-sm font-semibold text-ink-primary dark:text-white">{lendo ? "Lendo a planilha…" : "Selecionar planilha do funil/repasse"}</span>
        <span className="text-xs text-ink-muted">Clique ou arraste um arquivo .xlsx, .xls, .csv ou .tsv. Nada é gravado antes da sua confirmação.</span>
        <input
          type="file"
          accept={EXTENSOES_ACEITAS.join(",")}
          className="sr-only"
          disabled={lendo}
          onChange={(e) => {
            const arquivo = e.target.files?.[0];
            // Permite escolher o mesmo arquivo de novo.
            e.target.value = "";
            if (arquivo) onArquivo(arquivo);
          }}
        />
      </label>
    </section>
  );
}
