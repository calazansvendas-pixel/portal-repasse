"use client";

import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";

/** Tela de falha de qualquer página. O detalhe técnico fica no console, não na tela. */
export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-morar-bg p-4 dark:bg-[#12140F]">
      <div role="alert" className="surface-card flex w-full max-w-md flex-col items-center gap-3 p-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-morar-tint text-morar-primary">
          <TriangleAlert size={24} strokeWidth={1.75} aria-hidden />
        </span>
        <h1 className="text-lg font-bold text-ink-primary dark:text-white">Algo deu errado</h1>
        <p className="text-sm text-ink-secondary dark:text-white/70">
          Não foi possível carregar esta tela. Tente novamente; se continuar, avise quem administra o Portal de Repasse.
        </p>
        <button type="button" onClick={reset} className="btn-primary mt-2">
          <RotateCcw size={14} aria-hidden /> Tentar novamente
        </button>
      </div>
    </main>
  );
}
