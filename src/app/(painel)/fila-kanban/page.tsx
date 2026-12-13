"use client";

import { QuadroKanban } from "@/components/kanban/QuadroKanban";
import { Topbar } from "@/components/layout/Topbar";
import { useKanban } from "@/lib/hooks/useKanban";

export default function FilaKanbanPage() {
  const { dados, erro, marcar, baixar, gerarComIA } = useKanban();

  return (
    <div className="flex min-w-0 flex-col">
      <Topbar titulo="Fila Kanban" />
      {erro && <p className="rounded-md border border-status-danger/30 bg-status-danger/10 p-3 text-sm text-status-danger">{erro}</p>}
      {!dados && !erro && <p className="p-6 text-center text-sm text-ink-muted">Carregando a fila…</p>}
      {dados && <QuadroKanban dados={dados} onMarcar={marcar} onBaixar={baixar} onGerarIA={gerarComIA} />}
    </div>
  );
}
