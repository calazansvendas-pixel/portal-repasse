"use client";

import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { Modal } from "@/components/ui/Modal";
import { podeApagarCardComNotas } from "@/lib/auth/cargos";
import { useAuth } from "@/lib/auth/AuthContext";
import { useLotes } from "@/lib/hooks/useKanban";
import type { LoteImportacao, PastaComNotas } from "@/lib/kanban/lotes";
import { avisar } from "@/lib/store/avisos";

const DATA_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Planilhas já importadas, com a opção de desfazer cada uma. */
export function HistoricoImportacoes({ versao, bloqueado, onExcluido }: { versao: number; bloqueado: boolean; onExcluido: () => void }) {
  const { lotes, erro, conferirExclusao, excluir } = useLotes(versao);
  const { profile } = useAuth();
  const podeApagar = podeApagarCardComNotas(profile);
  const [alvo, setAlvo] = useState<LoteImportacao | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  /** null enquanto os cards com nota são conferidos. */
  const [comNotas, setComNotas] = useState<PastaComNotas[] | null>(null);
  const [erroConferencia, setErroConferencia] = useState<string | null>(null);
  /** Cards com nota marcados para exclusão. Começa vazio: nada é apagado por descuido. */
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const conferindo = useRef("");

  async function abrir(lote: LoteImportacao) {
    conferindo.current = lote.importId;
    setAlvo(lote);
    setComNotas(null);
    setErroConferencia(null);
    setMarcadas([]);
    try {
      const lista = await conferirExclusao(lote.importId);
      if (conferindo.current === lote.importId) setComNotas(lista);
    } catch (e) {
      if (conferindo.current === lote.importId) setErroConferencia(e instanceof Error ? e.message : "Não foi possível conferir os cards com notas.");
    }
  }

  async function confirmar() {
    if (!alvo || !comNotas) return;
    setExcluindo(true);
    try {
      const selecionadas = comNotas.filter((p) => podeApagar && marcadas.includes(p.id)).map(({ id, notas }) => ({ id, notas }));
      const { removidas, restauradas, preservadas, retornadas, protegidas } = await excluir(alvo.importId, selecionadas);
      const partes = [
        `Importação excluída: ${plural(removidas, "card removido", "cards removidos")} e ${plural(restauradas, "card restaurado", "cards restaurados")} ao estado anterior.`,
        preservadas && `${plural(preservadas, "card mantido por ter notas ou mensagens", "cards mantidos por terem notas ou mensagens")}.`,
        retornadas && `${plural(retornadas, "card voltou", "cards voltaram")} de Aguardando para a fila.`,
        protegidas && `${plural(protegidas, "card marcado foi mantido", "cards marcados foram mantidos")}: ganhou nota nova durante a conferência.`,
      ];
      avisar(partes.filter(Boolean).join(" "), 12000, "info");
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
              <Botao tom="editar" className="shrink-0 px-3" disabled={bloqueado || excluindo} onClick={() => abrir(l)}>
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
            <p>Só os efeitos desta planilha são desfeitos. Cards que vieram de outras importações não são apagados{podeApagar && ", a menos que você os marque abaixo"}.</p>
            <ul className="list-disc pl-5">
              <li>Cards que existem apenas por causa dela são removidos, junto com o que foi marcado neles.</li>
              <li>Cards que já existiam voltam à etapa e à observação anteriores, mantendo o checklist e as notas.</li>
              <li>Cards mantidos que estavam em Aguardando voltam para a fila ativa.</li>
              <li>{podeApagar ? "Cards com anotações só são apagados se você marcar abaixo." : "Cards com anotações são mantidos."}</li>
              <li>As regras do Painel das 26 Etapas não mudam.</li>
            </ul>
            {erroConferencia ? (
              <p role="alert" className="text-status-danger">
                {erroConferencia}
              </p>
            ) : !comNotas ? (
              <p className="text-ink-muted">Conferindo cards com anotações…</p>
            ) : comNotas.length > 0 ? (
              <fieldset className="overflow-hidden rounded-md border border-morar-divider dark:border-white/10">
                <legend className="sr-only">{podeApagar ? "Cards com anotações: marque os que devem ser excluídos definitivamente" : "Cards com anotações que serão mantidos"}</legend>
                <p className="border-b border-morar-divider bg-morar-panel px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5">
                  <strong className="text-ink-primary dark:text-white">{plural(comNotas.length, "card com anotações", "cards com anotações")}.</strong>{" "}
                  {podeApagar
                    ? "Marque só os que devem ser excluídos definitivamente, junto com as notas. Os desmarcados são mantidos."
                    : "Serão mantidos protegidos automaticamente, com as notas e mensagens enviadas preservadas; os que vieram de outra planilha voltam à etapa do lote anterior. Só Dono ou Administrador podem excluí-los."}
                </p>
                <ul className="divide-y divide-morar-divider dark:divide-white/10">
                  {comNotas.map((p) => (
                    <li key={p.id}>
                      <label className="flex items-start gap-3 px-3 py-2">
                        {podeApagar && (
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 shrink-0 accent-status-danger"
                          disabled={excluindo}
                          checked={marcadas.includes(p.id)}
                          onChange={() => setMarcadas((atual) => (atual.includes(p.id) ? atual.filter((x) => x !== p.id) : [...atual, p.id]))}
                        />
                        )}
                        <span className="min-w-0 text-xs">
                          <span className="block break-words font-semibold text-ink-primary dark:text-white">{p.cliente}</span>
                          <span className="block">
                            {p.numero ? `Pasta nº ${p.numero}` : "Sem número"} • etapa {p.etapa} • {plural(p.notas, "nota", "notas")}
                          </span>
                          <span className="block text-ink-muted">
                            {p.etapaRestaurada
                              ? `Existe em outra planilha; ${podeApagar ? "se mantida, volta" : "volta"} à etapa ${p.etapaRestaurada}.`
                              : `Só existe por causa desta planilha.${podeApagar ? "" : " Fica na etapa atual."}`}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Botao tom="editar" className="px-3" disabled={excluindo} onClick={() => setAlvo(null)}>
                Cancelar
              </Botao>
              <button type="button" className="btn-primary" disabled={excluindo || !comNotas} onClick={confirmar}>
                {excluindo ? "Excluindo…" : marcadas.length ? `Excluir importação e ${plural(marcadas.length, "card com notas", "cards com notas")}` : "Excluir Importação"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
