"use client";

import { useState } from "react";
import { ChevronDown, Copy, Sparkles } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { ROTULO_RETORNO, prazoDeEspera } from "@/lib/kanban/espera";
import { acaoDoAlerta, mensagemDoLote, tempoNaEtapa, tituloDoAlerta, type AlertaDeLote } from "@/lib/kanban/loteVolume";
import { dataHoraCurta } from "@/lib/kanban/pastas";
import type { GeracaoDoLote } from "@/lib/server/iaCards";
import { avisar } from "@/lib/store/avisos";
import { cn } from "@/lib/utils/cn";

export interface PropsDoAlerta {
  alerta: AlertaDeLote;
  feriados: ReadonlySet<string>;
  iaDisponivel: boolean;
  onGerar: (id: string) => Promise<GeracaoDoLote>;
  onCopiar: (id: string, origem: "ia" | "regras") => void;
  onAguardar: (id: string, motivo: string) => Promise<string | null>;
  onRetomar: (id: string) => Promise<string | null>;
}

/** Um card só para todas as pastas paradas numa etapa em modo "resumo de lote". */
export function CartaoAlertaLote({ alerta, feriados, iaDisponivel, onGerar, onCopiar, onAguardar, onRetomar }: PropsDoAlerta) {
  const [gerada, setGerada] = useState<GeracaoDoLote | null>(null);
  const [gerando, setGerando] = useState(false);
  // A IA não respondeu: o campo recebe o texto das regras.
  const [semResposta, setSemResposta] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [concluindo, setConcluindo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const { estado, pastas, aguardando, retorno, regra } = alerta;
  const gravada = estado.mensagemHash === alerta.hash ? (estado.mensagem ?? "") : "";
  const daIA = gerada?.origem === "ia" ? gerada.mensagem : gravada;
  // O campo nasce em branco: só a IA (a pedido) o preenche. Sem IA, ou se ela falhar, valem as regras.
  const mensagem = daIA || (!iaDisponivel || semResposta ? mensagemDoLote(alerta, new Date(), feriados) : "");

  async function salvar(acao: () => Promise<string | null>) {
    setSalvando(true);
    const erro = await acao();
    setSalvando(false);
    if (erro) avisar(erro);
    return !erro;
  }

  async function gerar() {
    setGerando(true);
    try {
      const texto = await onGerar(alerta.id);
      setGerada(texto);
      setSemResposta(texto.origem !== "ia");
      if (texto.origem !== "ia") avisar(texto.limite ? "A IA está ocupada agora: montei pelas regras. Tente de novo em um minuto." : "A IA não respondeu: montei pelas regras.", 4000, "info");
    } catch (e) {
      setSemResposta(true);
      avisar(e instanceof Error ? e.message : "Não foi possível gerar com a IA.");
    } finally {
      setGerando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensagem);
      avisar("Mensagem copiada.", 3000, "info");
      onCopiar(alerta.id, daIA ? "ia" : "regras");
    } catch {
      avisar("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  return (
    <article className={cn("surface-card overflow-hidden border-status-warning", retorno && "ring-2 ring-status-warning")}>
      <header className="card-header flex flex-col gap-1">
        <div className="flex flex-wrap gap-1">
          <span className="badge badge-critico">
            Alerta de Volume · {pastas.length} pastas (limite: {alerta.limite})
          </span>
          {retorno && <span className="badge badge-alerta">{ROTULO_RETORNO[retorno]}</span>}
        </div>
        <h3 className="break-words text-sm font-bold text-ink-primary dark:text-white">{tituloDoAlerta(alerta)}</h3>
        <p className="text-xs font-semibold text-morar-primary dark:text-brand-300">
          {alerta.responsavel || "Sem responsável definido"}
          {alerta.praca && <span className="font-normal text-ink-muted"> • {alerta.praca}</span>}
        </p>
      </header>

      <div className="flex flex-col gap-3 p-3">
        {aguardando ? (
          <section className="rounded-md border border-morar-divider bg-morar-soft p-2 text-xs text-ink-primary dark:border-white/10 dark:bg-white/5 dark:text-white">
            <h4 className="section-label mb-1">Aguardando retorno</h4>
            <p>
              Cobrado em {dataHoraCurta(estado.aguardandoDesde!)}
              {estado.aguardandoPorNome && ` por ${estado.aguardandoPorNome}`} • aguardando até {dataHoraCurta(estado.aguardandoPrazoEm!)}
            </p>
            {estado.aguardandoMotivo && <p className="break-words">Motivo: {estado.aguardandoMotivo}</p>}
            <Botao tom="editar" className="mt-2 px-3" disabled={salvando} onClick={() => salvar(() => onRetomar(alerta.id))}>
              Voltar para a fila
            </Botao>
          </section>
        ) : concluindo ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await salvar(() => onAguardar(alerta.id, motivo))) setConcluindo(false);
            }}
          >
            <input className="input-field" aria-label="Motivo da espera (opcional)" placeholder="Motivo (opcional)" maxLength={140} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <p className="text-[11px] text-ink-muted">Volta para a fila em {prazoDeEspera(alerta.codigo, new Date().toISOString(), undefined, alerta.regra).dias} dia(s) útil(eis), ou antes se entrar pasta nova no lote.</p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-primary" disabled={salvando}>
                {salvando ? "Salvando…" : "Confirmar"}
              </button>
              <Botao tom="editar" className="px-3" disabled={salvando} onClick={() => setConcluindo(false)}>
                Cancelar
              </Botao>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-[8px] border border-morar-primary/30 bg-morar-tint px-4 py-1 text-[13px] font-semibold text-morar-hover transition-colors hover:border-morar-primary/60 hover:bg-morar-soft dark:border-white/20 dark:bg-white/10 dark:text-brand-300"
            onClick={() => setConcluindo(true)}
          >
            Concluir ação / Colocar em Aguardando
          </button>
        )}

        <section className="rounded-md bg-morar-soft p-2 dark:bg-white/5">
          <h4 className="section-label mb-1">Ação a seguir</h4>
          <p className="break-words text-[13px] leading-relaxed text-ink-primary dark:text-white/90">{acaoDoAlerta(alerta)}</p>
        </section>

        <section>
          <h4 className="section-label mb-1">Pastas paradas ({pastas.length})</h4>
          <ol className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {pastas.map((p) => (
              <li key={p.id} className="rounded-md bg-morar-panel p-2 text-xs dark:bg-white/5">
                <p className="break-words font-semibold text-ink-primary dark:text-white">{p.cliente}</p>
                <p className="break-words text-ink-muted">
                  {[p.numero && `Pasta nº ${p.numero}`, p.corretor, tempoNaEtapa(p.etapaDesde, new Date(), feriados)].filter(Boolean).join(" • ")}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {regra.acao && (
          <details className="group rounded-md border border-morar-divider dark:border-white/10">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-ink-primary dark:text-white [&::-webkit-details-marker]:hidden">
              Regra do Gestor
              <ChevronDown size={14} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
            </summary>
            <p className="whitespace-pre-wrap break-words border-t border-morar-divider px-3 py-2 text-xs text-ink-secondary dark:border-white/10 dark:text-white/70">{regra.acao}</p>
          </details>
        )}

        <section>
          <h4 className="section-label mb-1">Mensagem do lote (Correspondente / Corretor)</h4>
          {mensagem && <p className="mb-1 text-[11px] text-ink-muted">{daIA ? "Gerada pela IA: leia antes de enviar." : "Montada pelas regras: leia antes de enviar."}</p>}
          <p
            className={cn(
              "max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-morar-field p-2 text-xs dark:text-white",
              mensagem ? "bg-morar-panel text-ink-primary dark:bg-white/5" : "min-h-[72px] border-dashed bg-white italic text-ink-muted dark:bg-transparent"
            )}
          >
            {mensagem || "Confira a lista acima e clique em 'Gerar com IA' para montar a cobrança do lote…"}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Botao tom={mensagem ? "verde" : "editar"} className="px-3 disabled:bg-morar-panel disabled:opacity-50 dark:disabled:bg-white/5" onClick={copiar} disabled={!mensagem}>
              <Copy size={14} /> Copiar Mensagem
            </Botao>
            {iaDisponivel && (
              <Botao tom={daIA ? "editar" : "verde"} className="px-3" onClick={gerar} disabled={gerando}>
                <Sparkles size={14} /> {gerando ? "Gerando…" : "Gerar com IA"}
              </Botao>
            )}
          </div>
        </section>
      </div>
    </article>
  );
}
