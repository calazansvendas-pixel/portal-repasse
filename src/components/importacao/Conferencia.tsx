"use client";

import { Check } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { Numeros } from "@/components/importacao/Numeros";
import type { Leitura } from "@/lib/kanban/planilha";
import type { ItemPrevia } from "@/lib/server/pastas";
import { cn } from "@/lib/utils/cn";

export interface PlanilhaConferida {
  nomeArquivo: string;
  leitura: Leitura;
  itens: ItemPrevia[];
  /** "código - nome" das etapas que a importação vai criar. */
  etapasNovas: string[];
}

const LINHAS_NA_PREVIA = 100;

const SITUACAO: Record<ItemPrevia["situacao"], { nome: string; classe: string }> = {
  nova: { nome: "Nova", classe: "bg-morar-tint text-morar-primary dark:bg-white/10 dark:text-brand-300" },
  mudou: { nome: "Mudou de etapa", classe: "badge-alerta" },
  mesma: { nome: "Mesma etapa", classe: "bg-morar-panel text-ink-secondary dark:bg-white/5 dark:text-white/70" },
};

interface Props {
  planilha: PlanilhaConferida;
  gravando: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/** Resumo de conferência: mostra o que será feito antes de gravar. */
export function Conferencia({ planilha: { nomeArquivo, leitura, itens, etapasNovas }, gravando, onConfirmar, onCancelar }: Props) {
  const quantas = (s: ItemPrevia["situacao"]) => itens.filter((i) => i.situacao === s).length;
  // Uma linha por pasta: o que sobrou de repetição já foi juntado na leitura (e de novo no servidor).
  const unificadas = Math.max(0, leitura.linhasBrutas - itens.length);
  const emVariasAbas = leitura.linhas.filter((l) => (l.abasPresentes?.length ?? 0) > 1).length;
  const abasLidas = leitura.abas.length || 1;

  return (
    <section className="surface-card overflow-hidden">
      <h2 className="card-header section-label">Resumo de conferência</h2>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <p className="break-all text-sm text-ink-secondary dark:text-white/70">
          Arquivo: <b className="text-ink-primary dark:text-white">{nomeArquivo}</b>. Nada foi gravado ainda.
        </p>

        <Numeros
          itens={[
            ["Abas lidas", abasLidas],
            ["Linhas brutas", leitura.linhasBrutas],
            ["Pastas únicas consolidadas", itens.length],
            ["Repetidas entre abas, unificadas", emVariasAbas],
          ]}
        />
        <Numeros
          itens={[
            ["Cards a criar", quantas("nova")],
            ["Cards a atualizar", quantas("mudou") + quantas("mesma")],
            ["Mudam de etapa", quantas("mudou")],
            ["Mesma etapa (só observação)", quantas("mesma")],
          ]}
        />

        {leitura.abas.length > 1 && (
          <div>
            <h3 className="section-label mb-2">Linhas por aba</h3>
            <ul className="flex flex-wrap gap-2">
              {leitura.abas.map((a) => (
                <li
                  key={a.nome}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs tabular-nums",
                    a.linhas ? "border-morar-field bg-white text-ink-primary dark:border-white/15 dark:bg-white/5 dark:text-white" : "border-dashed border-morar-field text-ink-muted dark:border-white/15"
                  )}
                >
                  <b>{a.nome}</b>
                  <span>{a.linhas === 0 ? "vazia (0)" : a.linhas}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {etapasNovas.length > 0 && (
          <p role="status" className="rounded-md border border-status-info/30 bg-status-info/10 p-3 text-xs text-ink-primary dark:text-white">
            <b>Etapa(s) nova(s) detectada(s) e incluída(s) automaticamente com regra padrão:</b> {etapasNovas.join("; ")} (você poderá personalizar no Painel das
            Etapas).
          </p>
        )}

        {(leitura.ignoradas.length > 0 || unificadas > 0) && (
          <div className="rounded-md border border-status-warning/40 bg-status-warning/10 p-3 text-xs text-ink-primary dark:text-white">
            {unificadas > 0 && (
              <p>
                {unificadas} linha(s) repetiam uma pasta (mesmo Número) e foram unificadas: vale a ocorrência de data mais recente, e o card mostra as abas por onde a pasta passou.
              </p>
            )}
            {leitura.ignoradas.length > 0 && (
              <>
                <p className="font-semibold">{leitura.ignoradas.length} linha(s) ficarão de fora:</p>
                <ul className="mt-1 list-inside list-disc">
                  {leitura.ignoradas.slice(0, 5).map((i) => (
                    <li key={`${i.aba ?? ""}-${i.linha}`}>
                      {i.aba ? `Aba ${i.aba}, ` : ""}Linha {i.linha}: {i.motivo}
                    </li>
                  ))}
                </ul>
                {leitura.ignoradas.length > 5 && <p className="mt-1">…e mais {leitura.ignoradas.length - 5}.</p>}
              </>
            )}
          </div>
        )}

        <div>
          <h3 className="section-label mb-2">Colunas reconhecidas</h3>
          <ul className="flex flex-wrap gap-2">
            {leitura.reconhecidas.map((c) => (
              <li key={c.campo} className="inline-flex items-center gap-1 rounded-md bg-morar-tint px-2 py-1 text-xs text-morar-primary dark:bg-white/10 dark:text-brand-300">
                <Check size={12} className="shrink-0" />
                <b>{c.campo}</b>
                {c.titulo !== c.campo && <span>← “{c.titulo}”</span>}
              </li>
            ))}
          </ul>
          {leitura.ausentes.length > 0 ? (
            <p className="mt-2 text-xs text-ink-secondary dark:text-white/70">
              <b>Não encontradas:</b> {leitura.ausentes.join(", ")}.
            </p>
          ) : (
            <p className="mt-2 text-xs text-ink-muted">Todas as colunas esperadas foram encontradas.</p>
          )}
        </div>

        <div>
          <h3 className="section-label mb-2">Prévia das linhas</h3>
          <div className="max-h-[420px] overflow-auto rounded-[8px] border border-morar-border dark:border-white/10">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="sticky top-0 bg-morar-panel text-ink-secondary dark:bg-[#1B1E17] dark:text-white/70">
                <tr>
                  {["Situação", "Etapa", "Cliente", "Empreendimento / Unidade", "Abas", "Observação"].map((t) => (
                    <th key={t} className="whitespace-nowrap px-3 py-2 font-semibold">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-ink-primary dark:text-white/90">
                {itens.slice(0, LINHAS_NA_PREVIA).map(({ linha, situacao, etapaAnterior }, i) => (
                  <tr key={i} className="border-t border-morar-divider align-top dark:border-white/10">
                    <td className="px-3 py-2">
                      <span className={cn("badge whitespace-nowrap", SITUACAO[situacao].classe)}>{SITUACAO[situacao].nome}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{situacao === "mudou" ? `${etapaAnterior} → ${linha.etapa}` : linha.etapa}</td>
                    <td className="px-3 py-2 font-medium">{linha.cliente}</td>
                    <td className="px-3 py-2">{[linha.empreendimento, linha.unidade].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{linha.abasPresentes?.join(", ") || "—"}</td>
                    <td className="max-w-[240px] truncate px-3 py-2 text-ink-secondary dark:text-white/70" title={linha.observacao}>
                      {linha.observacao || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {itens.length > LINHAS_NA_PREVIA && (
            <p className="mt-1 text-xs text-ink-muted">
              Mostrando {LINHAS_NA_PREVIA} de {itens.length}. Todas serão importadas.
            </p>
          )}
        </div>
      </div>

      <footer className="card-footer flex flex-wrap items-center justify-end gap-2">
        <Botao tom="editar" onClick={onCancelar} disabled={gravando}>
          Escolher outro arquivo
        </Botao>
        <Botao tom="verde" onClick={onConfirmar} disabled={gravando}>
          {gravando ? "Gravando…" : "Confirmar Importação"}
        </Botao>
      </footer>
    </section>
  );
}
