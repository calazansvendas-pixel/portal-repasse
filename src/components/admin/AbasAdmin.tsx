"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { menuDaRota, menusVisiveis, type MenuId } from "@/lib/auth/menus";
import { cn } from "@/lib/utils/cn";

const ROTULOS: Record<MenuId, string> = {
  painel_admin: "Usuários e configurações",
  painel_etapas: "Painel de Controle • 26 Etapas",
};

/** Abas do Painel do Administrador: cada pessoa vê só as que o perfil libera. */
export function AbasAdmin() {
  const { profile } = useAuth();
  const atual = menuDaRota(usePathname())?.id;
  const abas = profile ? menusVisiveis(profile) : [];
  if (abas.length < 2) return null;
  return (
    <nav aria-label="Abas do painel" className="flex gap-2 overflow-x-auto">
      {abas.map((a) => (
        <Link
          key={a.id}
          href={a.rota}
          aria-current={atual === a.id ? "page" : undefined}
          className={cn("pill", atual === a.id ? "pill-ativa" : "pill-inativa")}
        >
          {ROTULOS[a.id]}
        </Link>
      ))}
    </nav>
  );
}
