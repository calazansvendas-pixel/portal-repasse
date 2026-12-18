"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ChevronLeft, ChevronRight, FileUp, KanbanSquare, ListChecks, ShieldCheck } from "lucide-react";
import { nomeDoCargo } from "@/lib/auth/cargos";
import { menuDaRota, menusVisiveis, type MenuId } from "@/lib/auth/menus";
import type { UserProfile } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/types";
import { ehPracaOficial } from "@/lib/pracas";
import { cn } from "@/lib/utils/cn";

const CHAVE_RECOLHIDA = "sidebar-recolhida";

const ICONES: Record<MenuId, typeof ShieldCheck> = {
  painel_admin: ShieldCheck,
  painel_etapas: ListChecks,
  fila_kanban: KanbanSquare,
  importar_planilha: FileUp,
  relatorios: BarChart3,
};

export function Sidebar({ profile }: { profile: UserProfile }) {
  const pathname = usePathname();
  const items = menusVisiveis(profile).map((m) => ({ id: m.id, href: m.rota, label: m.nome, icon: ICONES[m.id] }));
  // Só afeta o layout em telas >= lg (o nav mobile já é compacto por conta própria).
  const [recolhida, setRecolhida] = useState(false);

  useEffect(() => {
    try {
      setRecolhida(localStorage.getItem(CHAVE_RECOLHIDA) === "1");
    } catch {
      // localStorage indisponível (modo privado, etc.) — segue expandida
    }
  }, []);

  function alternarRecolhida() {
    setRecolhida((atual) => {
      const novo = !atual;
      try {
        localStorage.setItem(CHAVE_RECOLHIDA, novo ? "1" : "0");
      } catch {
        // sem persistência — o toggle ainda funciona nesta sessão
      }
      return novo;
    });
  }

  const cargo = nomeDoCargo(profile.cargo);
  const subtitulo =
    profile.role === "assistente" && ehPracaOficial(profile.praca)
      ? [cargo ?? ROLE_LABEL[profile.role], profile.praca].join(" · ")
      : cargo ?? ROLE_LABEL[profile.role];

  return (
    <aside
      className={cn(
        "surface-card flex w-full shrink-0 flex-col gap-3 p-3 lg:gap-4 lg:transition-[width]",
        recolhida ? "lg:w-[76px]" : "lg:w-60"
      )}
    >
      <div className={cn("flex items-center justify-between gap-3 lg:justify-end", recolhida && "lg:justify-center")}>
        {/* No celular o cartão do usuário vem para o topo do menu */}
        <p className="min-w-0 truncate text-xs text-ink-secondary lg:hidden dark:text-white/60">
          <span className="font-semibold text-ink-primary dark:text-white">{profile.nome}</span> · {subtitulo}
        </p>
        <button
          type="button"
          onClick={alternarRecolhida}
          title={recolhida ? "Expandir menu" : "Recolher menu"}
          className="hidden shrink-0 rounded-md p-2 text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink-primary lg:flex dark:hover:bg-white/10 dark:hover:text-white"
        >
          {recolhida ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
      </div>

      <nav className="-mx-1 flex gap-2 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
        {items.map((item) => {
          const ativo = menuDaRota(pathname)?.id === item.id;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={recolhida ? item.label : undefined}
              className={cn(
                "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-[8px] px-3 text-[13px] font-medium transition-colors",
                recolhida && "lg:justify-center lg:px-2",
                ativo
                  ? "bg-brand-primary text-white"
                  : "text-ink-secondary hover:bg-surface-soft dark:text-white/70 dark:hover:bg-white/5"
              )}
            >
              <Icon size={16} className="shrink-0" />
              <span className={cn(recolhida && "lg:hidden")}>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div
        className={cn(
          "mt-auto hidden rounded-md bg-surface-green px-3 py-3 text-xs text-ink-secondary lg:block dark:bg-white/5 dark:text-white/60",
          recolhida && "lg:hidden"
        )}
      >
        <p className="font-semibold text-ink-primary dark:text-white">{profile.nome}</p>
        <p>{subtitulo}</p>
      </div>
    </aside>
  );
}
