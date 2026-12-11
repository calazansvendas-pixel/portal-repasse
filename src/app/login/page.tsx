"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { statusDoPerfil } from "@/lib/auth/cargos";
import { primeiraRota } from "@/lib/auth/menus";
import { LoginForm } from "@/components/LoginForm";
import { StatusDaConta } from "@/components/auth/StatusDaConta";

export default function LoginPage() {
  const { firebaseUser, profile, loading, avisoDono, signOut } = useAuth();
  const router = useRouter();
  const status = profile ? statusDoPerfil(profile) : null;
  const liberado = status === "ativo" && profile?.ativo === true;

  // Cada pessoa cai no primeiro menu liberado; sem nenhum, o painel mostra o aviso.
  const destino = liberado ? primeiraRota(profile!) ?? "/painel-administrador" : null;
  useEffect(() => {
    if (!loading && firebaseUser && destino) router.replace(destino);
  }, [loading, firebaseUser, destino, router]);

  if (loading || liberado) {
    return (
      <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-morar-bg dark:bg-[#12140F]">
        <Loader2 size={28} strokeWidth={2} className="animate-spin text-morar-primary dark:text-brand-300" aria-hidden />
        <p className="text-sm text-ink-muted">{loading ? "Verificando sua sessão…" : "Entrando no portal…"}</p>
      </div>
    );
  }
  if (!firebaseUser) return <LoginForm />;

  return (
    <StatusDaConta
      status={!status ? "semPerfil" : status === "ativo" ? "pausado" : status}
      email={firebaseUser.email}
      aviso={avisoDono}
      onSair={() => signOut()}
    />
  );
}
