"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { Modal } from "@/components/ui/Modal";
import { useLotes } from "@/lib/hooks/useKanban";
import type { LoteImportacao } from "@/lib/kanban/lotes";
import { avisar } from "@/lib/store/avisos";

const DATA_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Planilhas já importadas, com a opção de desfazer cada uma. */
export function HistoricoImportacoes({ versao, bloqueado, onExcluido }: { versao: number; bloqueado: boolean; onExcluido: () => void }) {
  const { lotes, erro, excluir } = useLotes(versao);
  const [alvo, setAlvo] = useState<LoteImportacao | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  async function confirmar() {
    if (!alvo) return;
    setExcluindo(true);
    try {
      const { removidas, restauradas } = await excluir(alvo.importId);
      avisar(
        `Importação excluída: ${plural(removidas, "card novo removido", "cards novos removidos")} e ${plural(restauradas, "card existente restaurado", "cards existentes restaurados")} ao estado anterior.`,
        12000,
        "info"
      );
      onExcluido();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Não foi possível excluir a importação.");
    } finally {
      setExcluindo(false);
      setAlvo(null);
    }
  }

  return (
    <section className="surface-card overflow-hidden">
      <h2 className="card-header section-label">Histórico de Planilhas Importadas</h2>

      {erro ? (
        <p role="alert" className="p-4 text-sm text-status-danger sm:p-5">
          {erro}
        </p>
      ) : !lotes ? (
        <p className="p-4 text-sm text-ink-muted sm:p-5">Carregando…</p>
      ) : !lotes.length ? (
        <p className="p-4 text-sm text-ink-muted sm:p-5">Nenhuma planilha registrada ainda. As próximas importações aparecem aqui.</p>
      ) : (
        <ul className="divide-y divide-morar-divider dark:divide-white/10">
          {lotes.map((l) => (
            <li key={l.importId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold text-ink-primary dark:text-white">{l.nomeArquivo}</p>
                <p className="text-xs text-ink-muted">
                  {DATA_HORA.format(new Date(l.dataHoraImportacao))}
                  {l.importadoPorNome && ` • ${l.importadoPorNome}`} • {plural(l.totalLinhas, "linha", "linhas")}
                </p>
                <p className="text-xs text-ink-secondary dark:text-white/70">
                  {plural(l.pastasCriadas, "pasta criada", "pastas criadas")} • {plural(l.pastasAtualizadas, "atualizada", "atualizadas")}
                </p>
              </div>
              <Botao tom="editar" className="shrink-0 px-3" disabled={bloqueado || excluindo} onClick={() => setAlvo(l)}>
                <Trash2 size={16} strokeWidth={1.75} /> Excluir Importação
              </Botao>
            </li>
          ))}
        </ul>
      )}

      {alvo && (
        <Modal titulo="Excluir Importação" onClose={() => !excluindo && setAlvo(null)}>
          <div className="flex flex-col gap-3 text-sm text-ink-secondary dark:text-white/70">
            <p>
              Desfazer <strong className="break-all text-ink-primary dark:text-white">{alvo.nomeArquivo}</strong>, importada em{" "}
              {DATA_HORA.format(new Date(alvo.dataHoraImportacao))}?
            </p>
            <p>Só os efeitos desta planilha são desfeitos. Cards que vieram de outras importações não são apagados.</p>
            <ul className="list-disc pl-5">
              <li>Cards que existem apenas por causa dela são removidos, junto com o que foi marcado neles.</li>
              <li>Cards que já existiam voltam à etapa e à observação anteriores, mantendo o checklist marcado.</li>
              <li>As regras do Painel das 26 Etapas não mudam.</li>
            </ul>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Botao tom="editar" className="px-3" disabled={excluindo} onClick={() => setAlvo(null)}>
                Cancelar
              </Botao>
              <button type="button" className="btn-primary" disabled={excluindo} onClick={confirmar}>
                {excluindo ? "Excluindo…" : "Excluir Importação"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
