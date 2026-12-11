"use client";

import { recarregarParametros } from "@/lib/hooks/useParametros";

/** Estado da leitura dos parâmetros comerciais; some quando a leitura deu certo. */
export function AvisoParametros({ carregando, erro }: { carregando: boolean; erro: string | null }) {
  if (carregando) {
    return (
      <p role="status" className="text-xs text-ink-muted">
        Carregando os parâmetros comerciais…
      </p>
    );
  }
  if (!erro) return null;
  return (
    <p role="alert" className="text-xs text-status-danger">
      {erro}{" "}
      <button type="button" onClick={recarregarParametros} className="font-semibold underline">
        Tentar novamente
      </button>
    </p>
  );
}
