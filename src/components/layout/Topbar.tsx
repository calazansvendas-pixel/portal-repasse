"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export function Topbar({ titulo, mostrarVoltar = false }: { titulo: string; mostrarVoltar?: boolean }) {
  const router = useRouter();

  return (
    <div className="mb-4 flex min-w-0 items-center gap-3">
      {mostrarVoltar && (
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Voltar"
          title="Voltar"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-morar-field bg-surface text-ink-secondary transition-colors hover:bg-surface-soft dark:border-white/15 dark:bg-[#1B1E17] dark:text-white/80 dark:hover:bg-white/5"
        >
          <ArrowLeft size={16} />
        </button>
      )}
      <h1 className="min-w-0 truncate text-base font-bold text-ink-primary sm:text-lg dark:text-white">{titulo}</h1>
    </div>
  );
}
