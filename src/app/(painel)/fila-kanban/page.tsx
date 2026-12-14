"use client";

import { QuadroKanban } from "@/components/kanban/QuadroKanban";
import { Topbar } from "@/components/layout/Topbar";
import { useKanban } from "@/lib/hooks/useKanban";

export default function FilaKanbanPage() {
  const { lote, dados, erro, preparando, baixar, gerarComIA, registrarCopia, registrarEnvio, carregarEnvios, adicionarNota, aguardar, retomar, concluir, reabrir, adicionarItem, removerItem } = useKanban();

  return (
    <div className="flex min-w-0 flex-col">
      <Topbar titulo="Fila Kanban" />
      {erro && <p className="rounded-md border border-status-danger/30 bg-status-danger/10 p-3 text-sm text-status-danger">{erro}</p>}
      {!dados && !erro && <p className="p-6 text-center text-sm text-ink-muted">Carregando a fila…</p>}
      {preparando > 0 && (
        <p role="status" className="surface-card px-4 py-2 text-xs text-ink-secondary dark:text-white/70">
          A IA está preparando {preparando} {preparando === 1 ? "card" : "cards"}. Enquanto isso, a mensagem é a das regras.
        </p>
      )}
      {dados && <QuadroKanban lote={lote} dados={dados} onBaixar={baixar} onGerarIA={gerarComIA} onCopiar={registrarCopia} onEnviar={registrarEnvio} onCarregarEnvios={carregarEnvios} onAdicionarNota={adicionarNota} onAguardar={aguardar} onRetomar={retomar} onConcluir={concluir} onReabrir={reabrir} onAdicionarItem={adicionarItem} onRemoverItem={removerItem} />}
    </div>
  );
}
