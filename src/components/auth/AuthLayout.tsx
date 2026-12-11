"use client";

import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import Image from "next/image";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { cn } from "@/lib/utils/cn";

/** Telas de Login e Criar conta (padrão Morar): barra branca com a marca e conteúdo centralizado. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-morar-bg text-sm dark:bg-[#12140F]">
      <Cabecalho>
        <ThemeToggle />
      </Cabecalho>
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}

export function AuthCard({ children, centro }: { children: ReactNode; centro?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-morar-border bg-white px-5 py-6 shadow-sm sm:p-8 dark:border-white/10 dark:bg-[#1B1E17]",
        centro && "text-center"
      )}
    >
      {children}
    </div>
  );
}

export function AuthTitulo({ titulo, subtitulo, comIcone }: { titulo: string; subtitulo: string; comIcone?: boolean }) {
  return (
    <div className="mb-6 text-center">
      {comIcone && (
        <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[8px] bg-morar-tint">
          <Image src="/logos/logo-morar-icon.png" alt="" width={24} height={24} className="h-6 w-6 object-contain" />
        </span>
      )}
      <h1 className="text-lg font-bold text-ink-primary dark:text-white">{titulo}</h1>
      <p className="mt-1 text-xs leading-relaxed text-ink-secondary dark:text-white/60">{subtitulo}</p>
    </div>
  );
}

export function AuthAlerta({ tipo, children }: { tipo: "erro" | "ok"; children: ReactNode }) {
  const Icone = tipo === "erro" ? AlertCircle : CheckCircle2;
  return (
    <div
      role={tipo === "erro" ? "alert" : "status"}
      className={cn(
        "mb-4 flex items-start gap-2 rounded-md px-3 py-3 text-xs leading-relaxed",
        tipo === "erro" ? "bg-status-danger/10 text-status-danger" : "bg-brand-100 text-brand-900"
      )}
    >
      <Icone size={16} strokeWidth={2} className="mt-px shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function AuthCampo({
  rotulo,
  obrigatorio,
  opcional,
  dica,
  children,
}: {
  rotulo: string;
  obrigatorio?: boolean;
  opcional?: boolean;
  dica?: string;
  children: ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-xs font-semibold text-ink-secondary dark:text-white/70">
        {rotulo}
        {obrigatorio && <span className="ml-1 text-status-danger">*</span>}
        {opcional && <span className="ml-1 font-normal text-ink-muted">(opcional)</span>}
      </span>
      {children}
      {dica && <span className="mt-2 block text-[11px] text-ink-muted">{dica}</span>}
    </label>
  );
}

/** Senha com o botão de mostrar/ocultar (Eye / EyeOff). */
export function CampoSenha(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [mostrar, setMostrar] = useState(false);
  const texto = mostrar ? "Ocultar senha" : "Mostrar senha";
  const Icone = mostrar ? EyeOff : Eye;
  return (
    <span className="relative block">
      <input {...props} type={mostrar ? "text" : "password"} className="input-field h-10 pr-11" />
      <button
        type="button"
        onClick={() => setMostrar((v) => !v)}
        title={texto}
        aria-label={texto}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-ink-muted hover:text-ink-secondary"
      >
        <Icone size={16} strokeWidth={2} />
      </button>
    </span>
  );
}
