import type { ReactNode } from "react";
import Image from "next/image";

/** Header superior padrão Morar: marca à esquerda, ações da tela à direita. */
export function Cabecalho({ children }: { children?: ReactNode }) {
  return (
    <header className="w-full border-b border-morar-border bg-white print:hidden dark:border-white/10 dark:bg-[#1B1E17]">
      <div className="mx-auto flex h-14 max-w-content items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-morar-tint">
            <Image src="/logos/logo-morar-icon.png" alt="Morar" width={24} height={24} className="h-6 w-6 object-contain" priority />
          </span>
          <span className="truncate font-display text-base font-bold tracking-tight text-ink-primary dark:text-white">
            Portal de Repasse
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">{children}</div>
      </div>
    </header>
  );
}
