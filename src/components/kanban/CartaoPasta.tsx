"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Copy, Sparkles } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { etapaDoCatalogo } from "@/lib/etapas/catalogo";
import { modosDaEtapa } from "@/lib/etapas/mensagens";
import type { Regra } from "@/lib/etapas/regras";
import { documentosDaPasta, idDoExtra } from "@/lib/kanban/documentos";
import {
  alertasDaPasta,
  chaveChecklist,
  dataHoraCurta,
  mensagemDaPasta,
  oQueFazer,
  resumoDaLinhaDoTempo,
  type PastaOperacional,
} from "@/lib/kanban/pastas";
import type { Parametros } from "@/lib/parametros";
import type { TextoDaPasta } from "@/lib/server/ia";
import { avisar } from "@/lib/store/avisos";
import { cn } from "@/lib/utils/cn";

interface Props {
  pasta: PastaOperacional;
  regra: Regra;
  praca: string;
  responsavel: string;
  parametros: Parametros;
  /** false enquanto os parâmetros não foram lidos do banco: copiar fica bloqueado. */
  parametrosProntos: boolean;
  iaDisponivel: boolean;
  onMarcar: (id: string, etapa: string, marcados: string[]) => Promise<string | null>;
  onBaixar: (id: string, documento: string, marcado: boolean) => Promise<string | null>;
  onGerarIA: (id: string, modo: string, falouPorTelefone: boolean) => Promise<TextoDaPasta>;
}

function Recolhivel({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group rounded-md border border-morar-divider dark:border-white/10">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-ink-primary dark:text-white [&::-webkit-details-marker]:hidden">
        {titulo}
        <ChevronDown size={14} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-morar-divider px-3 py-2 dark:border-white/10">{children}</div>
    </details>
  );
}

export function CartaoPasta({ pasta, regra, praca, responsavel, parametros, parametrosProntos, iaDisponivel, onMarcar, onBaixar, onGerarIA }: Props) {
  const passos = etapaDoCatalogo(pasta.etapa)?.passos ?? [];
  const modos = modosDaEtapa(pasta.etapa);
  const [marcados, setMarcados] = useState<string[]>(pasta.checklist?.[chaveChecklist(pasta.etapa)] ?? []);
  const [baixados, setBaixados] = useState<string[]>(pasta.checklist?.documentos ?? []);
  const [falou, setFalou] = useState(false);
  const [modo, setModo] = useState(modos[0].id);
  const [ia, setIa] = useState<TextoDaPasta | null>(null);
  const [gerando, setGerando] = useState(false);

  const alertas = alertasDaPasta(pasta, parametros);
  const mensagem = ia?.mensagem ?? mensagemDaPasta(regra, pasta, { modo, falouPorTelefone: falou, parametros });
  const resumo = ia?.resumo ?? resumoDaLinhaDoTempo(pasta.historicoImportacoes);
  const historico = [...pasta.historicoImportacoes].sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  const documentos = documentosDaPasta(pasta);
  for (const texto of ia?.documentos ?? []) {
    if (!documentos.some((d) => d.id === idDoExtra(texto))) documentos.push({ id: idDoExtra(texto), texto, daObservacao: true });
  }
  const total = passos.length + documentos.length;
  const feitos = passos.filter((p) => marcados.includes(p)).length + documentos.filter((d) => baixados.includes(d.id)).length;

  async function alternarDocumento(id: string) {
    const marcar = !baixados.includes(id);
    const aplicar = (ligado: boolean) => setBaixados((atual) => (ligado ? [...new Set([...atual, id])] : atual.filter((x) => x !== id)));
    aplicar(marcar);
    const erro = await onBaixar(pasta.id, id, marcar);
    if (erro) {
      aplicar(!marcar);
      avisar(erro);
    }
  }

  async function alternar(passo: string) {
    const antes = marcados;
    const depois = antes.includes(passo) ? antes.filter((p) => p !== passo) : [...antes, passo];
    setMarcados(depois);
    const erro = await onMarcar(pasta.id, pasta.etapa, depois);
    if (erro) {
      setMarcados(antes);
      avisar(erro);
    }
  }

  async function gerar() {
    setGerando(true);
    try {
      const texto = await onGerarIA(pasta.id, modo, falou);
      setIa(texto);
      if (texto.origem === "regras") avisar("A IA não respondeu; ficou a mensagem das regras.", 4000, "info");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Não foi possível gerar com a IA.");
    } finally {
      setGerando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensagem);
      avisar("Mensagem copiada.", 3000, "info");
    } catch {
      avisar("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  return (
    <article className="surface-card overflow-hidden">
      <header className="card-header flex flex-col gap-1">
        <h3 className="break-words text-sm font-bold text-ink-primary dark:text-white">{pasta.cliente}</h3>
        {pasta.numero && <p className="text-xs text-ink-muted">Pasta nº {pasta.numero}</p>}
        {pasta.corretor && <p className="break-words text-xs text-ink-muted">{pasta.corretor}</p>}
        <p className="text-xs font-semibold text-morar-primary dark:text-brand-300">
          {responsavel || "Sem responsável definido"}
          {praca && <span className="font-normal text-ink-muted"> • {praca}</span>}
        </p>
        {alertas.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {alertas.map((a) => (
              <span key={a.id} title={a.detalhe} className={cn("badge", a.tom === "critico" ? "badge-critico" : "badge-alerta")}>
                {a.rotulo}
              </span>
            ))}
          </div>
        )}
      </header>

      <div className="flex flex-col gap-3 p-3">
        <section>
          <h4 className="section-label mb-1">O que fazer agora</h4>
          <ul className="flex flex-col gap-1 text-xs text-ink-primary dark:text-white/90">
            {oQueFazer(regra, pasta, alertas).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {alertas
            .filter((a) => a.id !== "meta080")
            .map((a) => (
              <p key={a.id} className="mt-1 text-[11px] text-ink-muted">
                {a.detalhe}
              </p>
            ))}
          <p className="mt-2 whitespace-pre-wrap break-words rounded-md bg-morar-panel p-2 text-xs text-ink-secondary dark:bg-white/5 dark:text-white/70">
            {pasta.motivo && (
              <>
                <b>Motivo:</b> {pasta.motivo}
                {"\n"}
              </>
            )}
            <b>Observação:</b> {pasta.observacao || "sem observação na última planilha."}
          </p>
          <label className="mt-2 flex items-center gap-2 text-xs text-ink-primary dark:text-white">
            <input
              type="checkbox"
              className="h-4 w-4 accent-morar-primary"
              checked={falou}
              onChange={(e) => {
                setFalou(e.target.checked);
                setIa(null);
              }}
            />
            Consegui falar por telefone com o corretor
          </label>
          {modos.length > 1 && (
            <div role="group" aria-label="Situação do lançamento" className="mt-2 flex flex-wrap gap-1">
              {modos.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={modo === m.id}
                  onClick={() => {
                    setModo(m.id);
                    setIa(null);
                  }}
                  className={cn("pill", modo === m.id ? "pill-ativa" : "pill-inativa")}
                >
                  {m.nome}
                </button>
              ))}
            </div>
          )}
        </section>

        {total > 0 && (
          <Recolhivel titulo={`Checklist (${feitos}/${total})`}>
            <ul className="flex flex-col gap-2">
              {passos.map((p) => (
                <li key={p}>
                  <label className="flex items-start gap-2 text-xs text-ink-primary dark:text-white/90">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-morar-primary" checked={marcados.includes(p)} onChange={() => alternar(p)} />
                    <span className={cn(marcados.includes(p) && "text-ink-muted line-through")}>{p}</span>
                  </label>
                </li>
              ))}
            </ul>
            {documentos.length > 0 && (
              <>
                <h5 className="section-label mb-2 mt-3 border-t border-morar-divider pt-2 dark:border-white/10">Documentos</h5>
                <ul className="flex flex-col gap-2">
                  {documentos.map((d) => (
                    <li key={d.id}>
                      <label className="flex items-start gap-2 text-xs text-ink-primary dark:text-white/90">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-morar-primary" checked={baixados.includes(d.id)} onChange={() => alternarDocumento(d.id)} />
                        <span className="min-w-0 break-words">
                          <span className={cn(baixados.includes(d.id) && "text-ink-muted line-through")}>{d.texto}</span>
                          {d.daObservacao && <span className="ml-1 whitespace-nowrap rounded bg-morar-tint px-1 text-[10px] font-semibold text-morar-primary dark:bg-white/10 dark:text-brand-300">Obs. da pasta</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Recolhivel>
        )}

        <Recolhivel titulo={`Histórico de Planilhas & Resumo no Tempo (${historico.length})`}>
          <ol className="flex flex-col gap-1 text-xs text-ink-secondary dark:text-white/70">
            {historico.map((h) => (
              <li key={`${h.dataHora}-${h.nomeArquivo}`} title={h.nomeArquivo} className="break-words">
                <b>Planilha de {dataHoraCurta(h.dataHora)}</b> • Etapa {h.etapa}: {h.observacao || "sem observação"}
              </li>
            ))}
          </ol>
          <div className="mt-2 rounded-md bg-morar-soft p-2 dark:bg-white/5">
            <h5 className="section-label mb-1">Resumo da Linha do Tempo (IA)</h5>
            <ul className="flex flex-col gap-1 text-xs text-ink-primary dark:text-white/90">
              {resumo.map((frase) => (
                <li key={frase} className="break-words">
                  {frase}
                </li>
              ))}
            </ul>
          </div>
        </Recolhivel>

        <section>
          <h4 className="section-label mb-1">Sugestão de Mensagem IA para o Corretor</h4>
          <p className="mb-1 text-[11px] text-ink-muted">{ia?.origem === "ia" ? "Gerada pela IA: leia antes de enviar." : "Montada automaticamente pelas regras oficiais da etapa."}</p>
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-morar-field bg-morar-panel p-2 text-xs text-ink-primary dark:bg-white/5 dark:text-white">
            {parametrosProntos ? mensagem : "Carregando os parâmetros comerciais…"}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Botao tom="verde" onClick={copiar} disabled={!parametrosProntos}>
              <Copy size={14} /> Copiar Mensagem
            </Botao>
            {iaDisponivel && (
              <Botao tom="editar" onClick={gerar} disabled={gerando}>
                <Sparkles size={14} /> {gerando ? "Gerando…" : "Gerar com IA"}
              </Botao>
            )}
          </div>
        </section>
      </div>
    </article>
  );
}
