"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { statusDoPerfil } from "@/lib/auth/cargos";
import { LogOut } from "lucide-react";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { Sidebar } from "@/components/layout/Sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GuardaDeMenu } from "@/components/layout/GuardaDeMenu";
import { Avisos } from "@/components/ui/Avisos";

export default function PainelLayout({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, loading, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Mesmo rigor do firestore.rules: só `ativo === true` entra (campo ausente também não). Sem sessão,
  // sem perfil, pendente, pausado ou excluído: o painel não abre e o /login mostra a tela certa.
  const liberado = !!firebaseUser && !!profile && profile.ativo === true && statusDoPerfil(profile) === "ativo";
  useEffect(() => {
    if (!loading && !liberado) router.replace("/login");
  }, [loading, liberado, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-morar-bg dark:bg-[#12140F]">
        <p className="text-sm text-ink-muted">Carregando…</p>
      </div>
    );
  }

  if (!liberado || !profile) return null;

  return (
    <div className="min-h-screen bg-morar-bg dark:bg-[#12140F]">
      <Cabecalho>
        <ThemeToggle />
        <button
          type="button"
          onClick={() => signOut()}
          aria-label="Sair"
          title="Sair"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-morar-field bg-white text-ink-secondary transition-colors hover:bg-status-danger/10 hover:text-status-danger dark:border-white/15 dark:bg-[#1B1E17] dark:text-white/80"
        >
          <LogOut size={16} />
        </button>
      </Cabecalho>
      <div className="mx-auto flex max-w-content flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6 lg:flex-row lg:gap-6">
        <Sidebar profile={profile} />
        <main className="min-w-0 flex-1">
          <GuardaDeMenu perfil={profile} caminho={pathname}>
            {children}
          </GuardaDeMenu>
        </main>
      </div>
      <Avisos />
    </div>
  );
}
