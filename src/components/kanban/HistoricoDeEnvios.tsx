"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { MensagemEnviada } from "@/lib/types";

interface Props {
  id: string;
  total: number;
  carregar: (id: string) => Promise<MensagemEnviada[]>;
  quando: (iso: string) => string;
  onCopiar: (texto: string) => void;
}

/** Acordeão "Histórico de Mensagens Enviadas": os textos só são lidos quando alguém o abre. */
export function HistoricoDeEnvios({ id, total, carregar, quando, onCopiar }: Props) {
  const [aberto, setAberto] = useState(false);
  const [envios, setEnvios] = useState<MensagemEnviada[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  // Um envio novo (o total muda) com o acordeão aberto relê a lista.
  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    setFalhou(false);
    carregar(id).then(
      (lista) => vale && setEnvios(lista),
      () => vale && setFalhou(true)
    );
    return () => {
      vale = false;
    };
  }, [aberto, id, total, tentativa, carregar]);

  return (
    <details className="group rounded-md border border-morar-divider dark:border-white/10" onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-ink-primary dark:text-white [&::-webkit-details-marker]:hidden">
        Histórico de Mensagens Enviadas ({total})
        <ChevronDown size={14} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-morar-divider px-3 py-2 dark:border-white/10">
        {falhou ? (
          <p role="alert" className="text-xs text-status-danger">
            Não foi possível carregar o histórico.{" "}
            <button type="button" className="font-semibold underline" onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </button>
          </p>
        ) : !envios ? (
          <p className="text-xs text-ink-muted">Carregando…</p>
        ) : (
          <ol className="flex max-h-96 flex-col gap-2 overflow-y-auto">
            {envios.map((m) => (
              <li key={m.id} className="rounded-md bg-morar-panel p-2 text-xs dark:bg-white/5">
                <p className="break-words text-[11px] text-ink-muted">
                  {quando(m.enviadoEm)} • {m.enviadoPorNome || "Sem nome"} • etapa {m.etapa.codigo}
                  {m.etapa.nome && ` - ${m.etapa.nome}`}
                </p>
                <p className="whitespace-pre-wrap break-words text-ink-primary dark:text-white/90">{m.texto}</p>
                <button type="button" className="mt-1 text-[11px] font-semibold text-morar-primary underline dark:text-brand-300" onClick={() => onCopiar(m.texto)}>
                  Copiar novamente
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
}
