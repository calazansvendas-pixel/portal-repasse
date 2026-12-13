"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Copy, Sparkles } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { etapaDoCatalogo } from "@/lib/etapas/catalogo";
import { modosDaEtapa } from "@/lib/etapas/mensagens";
import type { Regra } from "@/lib/etapas/regras";
import type { ChecklistDoCard } from "@/lib/kanban/checklist";
import { documentosDaPasta } from "@/lib/kanban/documentos";
import { estadoDoPrompt, hashConteudo, modoAutomatico } from "@/lib/kanban/iaCard";
import { ROTULO_RETORNO, emEspera, esperaVencida, prazoDeEspera } from "@/lib/kanban/espera";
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
import type { Geracao } from "@/lib/server/iaCards";
import { avisar } from "@/lib/store/avisos";
import { cn } from "@/lib/utils/cn";

interface Props {
  pasta: PastaOperacional;
  regra: Regra;
  praca: string;
  responsavel: string;
  parametros: Parametros;

  /** Datas fora da contagem de dias úteis. */

  feriados: ReadonlySet<string>;
  /** false enquanto os parâmetros não foram lidos do banco: copiar fica bloqueado. */
  parametrosProntos: boolean;
  iaDisponivel: boolean;
  onMarcar: (id: string, etapa: string, marcados: string[]) => Promise<string | null>;
  onBaixar: (id: string, documento: string, marcado: boolean) => Promise<string | null>;
  onGerarIA: (id: string, modo: string, falouPorTelefone: boolean, checklist: ChecklistDoCard, forcar: boolean) => Promise<Geracao>;
  onCopiar: (id: string, copia: { modo: string; falouPorTelefone: boolean; origem: "ia" | "regras" }) => void;
  onAdicionarNota: (id: string, texto: string) => Promise<string | null>;
  onAguardar: (id: string, motivo: string) => Promise<string | null>;
  onRetomar: (id: string) => Promise<string | null>;
  onAdicionarItem: (id: string, texto: string) => Promise<string | null>;
  onRemoverItem: (id: string, item: string) => Promise<string | null>;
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

export function CartaoPasta({ pasta, regra, praca, responsavel, parametros, feriados, parametrosProntos, iaDisponivel, onMarcar, onBaixar, onGerarIA, onCopiar, onAdicionarNota, onAguardar, onRetomar, onAdicionarItem, onRemoverItem }: Props) {
  const passos = etapaDoCatalogo(pasta.etapa)?.passos ?? [];
  const modos = modosDaEtapa(pasta.etapa);
  const [marcados, setMarcados] = useState<string[]>(pasta.checklist?.[chaveChecklist(pasta.etapa)] ?? []);
  const [baixados, setBaixados] = useState<string[]>(pasta.checklist?.documentos ?? []);
  // O que a IA já preparou para o conteúdo atual da pasta.
  const salva = pasta.mensagemSugeridaIA && pasta.iaMeta?.hash === hashConteudo(pasta) ? pasta.iaMeta : null;
  const [falou, setFalou] = useState(salva?.falouPorTelefone ?? false);
  const [modo, setModo] = useState(() => salva?.modo ?? modoAutomatico(pasta));
  const [gerada, setGerada] = useState<Geracao | null>(null);
  const [gerando, setGerando] = useState(false);
  const [perguntar, setPerguntar] = useState(false);
  const [nota, setNota] = useState("");
  const [item, setItem] = useState("");
  const [motivo, setMotivo] = useState("");
  const [concluindo, setConcluindo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const aguardando = emEspera(pasta);
  // Venceu com o quadro aberto: já aparece como retorno, antes de o servidor gravar.
  const retorno = esperaVencida(pasta) ? "PRAZO_VENCIDO" : aguardando ? null : (pasta.retornoMotivo ?? null);
  const destaque = retorno && retorno !== "MANUAL";
  const notas = [...(pasta.notasOperacionais ?? [])].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

  /** true = gravou. */
  async function salvar(acao: () => Promise<string | null>) {
    setSalvando(true);
    const erro = await acao();
    setSalvando(false);
    if (erro) avisar(erro);
    return !erro;
  }

  const alertas = alertasDaPasta(pasta, parametros, new Date(), feriados);
  // O que acabou de ser gerado vale mais que o gravado (que chega com o próximo carregamento).
  const ia: Geracao | null =
    gerada ?? (salva ? { mensagem: pasta.mensagemSugeridaIA!, resumo: salva.resumo, orientacao: pasta.orientacaoIA, origem: "ia", meta: salva } : null);
  // A mensagem gerada só aparece na situação (e no telefone) para os quais foi escrita.
  const daIA = ia?.meta && ia.meta.modo === modo && ia.meta.falouPorTelefone === falou ? ia : null;
  const resumo = ia?.resumo.length ? ia.resumo : resumoDaLinhaDoTempo(pasta.historicoImportacoes);
  const historico = [...pasta.historicoImportacoes].sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  const documentos = documentosDaPasta(pasta);
  const separar = <T,>(itens: T[], feito: (item: T) => boolean, nome: (item: T) => string) => ({
    pendentes: itens.filter((i) => !feito(i)).map(nome),
    concluidos: itens.filter(feito).map(nome),
  });
  const documentosDaTela = separar(documentos, (d) => baixados.includes(d.id), (d) => d.texto);
  const mensagem = daIA?.mensagem ?? mensagemDaPasta(regra, pasta, { modo, falouPorTelefone: falou, parametros, documentos: documentosDaTela });
  const total = passos.length + documentos.length;
  const feitos = passos.filter((p) => marcados.includes(p)).length + documentos.filter((d) => baixados.includes(d.id)).length;

  const estadoAtual = estadoDoPrompt({
    documentos: documentosDaTela.pendentes,
    passos: passos.filter((p) => !marcados.includes(p)),
    notas: notas.map((n) => n.id),
    observacao: pasta.observacao,
    motivo: pasta.motivo,
    modo,
    falouPorTelefone: falou,
  });
  const semMudanca = daIA?.meta?.estado === estadoAtual;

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

  async function gerar(forcar: boolean) {
    // Nada mudou: a mensagem em tela já é a resposta, e outra chamada só se a pessoa pedir.
    if (!forcar && semMudanca) return setPerguntar(true);
    setPerguntar(false);
    setGerando(true);
    try {
      const checklist = { documentos: documentosDaTela, passos: separar(passos, (p) => marcados.includes(p), (p) => p) };
      const texto = await onGerarIA(pasta.id, modo, falou, checklist, forcar);
      if (texto.origem === "ia") setGerada(texto);
      else avisar(texto.limite ? "A IA está ocupada agora; tente em um minuto." : "A IA não respondeu; a mensagem em tela continua.", 4000, "info");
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
      onCopiar(pasta.id, { modo, falouPorTelefone: falou, origem: daIA ? "ia" : "regras" });
    } catch {
      avisar("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  return (
    <article className={cn("surface-card overflow-hidden", destaque && "ring-2 ring-status-warning")}>
      <header className="card-header flex flex-col gap-1">
        <h3 className="break-words text-sm font-bold text-ink-primary dark:text-white">{pasta.cliente}</h3>
        {pasta.numero && <p className="text-xs text-ink-muted">Pasta nº {pasta.numero}</p>}
        {pasta.corretor && <p className="break-words text-xs text-ink-muted">{pasta.corretor}</p>}
        <p className="text-xs font-semibold text-morar-primary dark:text-brand-300">
          {responsavel || "Sem responsável definido"}
          {praca && <span className="font-normal text-ink-muted"> • {praca}</span>}
        </p>
        {(alertas.length > 0 || destaque) && (
          <div className="flex flex-wrap gap-1 pt-1">
            {destaque && <span className={cn("badge", retorno === "PRAZO_VENCIDO" ? "badge-critico" : "badge-alerta")}>{ROTULO_RETORNO[retorno]}</span>}
            {alertas.map((a) => (
              <span key={a.id} title={a.detalhe} className={cn("badge", a.tom === "critico" ? "badge-critico" : "badge-alerta")}>
                {a.rotulo}
              </span>
            ))}
          </div>
        )}
      </header>

      <div className="flex flex-col gap-3 p-3">
        {aguardando ? (
          <section className="rounded-md border border-morar-divider bg-morar-soft p-2 text-xs text-ink-primary dark:border-white/10 dark:bg-white/5 dark:text-white">
            <h4 className="section-label mb-1">Aguardando retorno</h4>
            <p>
              Desde {dataHoraCurta(pasta.aguardandoDesde!)} • prazo {dataHoraCurta(pasta.aguardandoPrazoEm!)}
            </p>
            {pasta.aguardandoMotivo && <p className="break-words">Motivo: {pasta.aguardandoMotivo}</p>}
            <Botao tom="editar" className="mt-2 px-3" disabled={salvando} onClick={() => salvar(() => onRetomar(pasta.id))}>
              Voltar para a fila
            </Botao>
          </section>
        ) : concluindo ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await salvar(() => onAguardar(pasta.id, motivo))) setConcluindo(false);
            }}
          >
            <input className="input-field" aria-label="Motivo da espera (opcional)" placeholder="Motivo (opcional)" maxLength={140} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <p className="text-[11px] text-ink-muted">Volta para a fila em {prazoDeEspera(pasta.etapa, new Date().toISOString()).dias} dia(s) útil(eis), ou antes se a planilha trouxer novidade.</p>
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
          <button type="button" className="btn-primary w-full" onClick={() => setConcluindo(true)}>
            Concluir ação / Colocar em Aguardando
          </button>
        )}

        <section>
          <h4 className="section-label mb-1">O que fazer agora</h4>
          <ul className="flex flex-col gap-1 text-xs text-ink-primary dark:text-white/90">
            {oQueFazer(regra, pasta, alertas).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {!!ia?.orientacao?.length && (
            <div className="mt-2 rounded-md bg-morar-soft p-2 dark:bg-white/5">
              <h5 className="section-label mb-1">Preparado pela IA para este card</h5>
              <ul className="flex flex-col gap-1 text-xs text-ink-primary dark:text-white/90">
                {ia.orientacao.map((frase) => (
                  <li key={frase} className="break-words">
                    {frase}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
                setPerguntar(false);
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
                    setPerguntar(false);
                  }}
                  className={cn("pill", modo === m.id ? "pill-ativa" : "pill-inativa")}
                >
                  {m.nome}
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <h4 className="section-label mb-1">Anotações ({notas.length})</h4>
          {notas.length > 0 && (
            <ol className="mb-2 flex max-h-40 flex-col gap-1 overflow-y-auto">
              {notas.map((n) => (
                <li key={n.id} className="rounded-md bg-morar-panel p-2 text-xs dark:bg-white/5">
                  <p className="text-[11px] text-ink-muted">
                    {n.autorNome || "Sem nome"} • {dataHoraCurta(n.criadoEm)} • etapa {n.etapaCodigo}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-ink-primary dark:text-white/90">{n.texto}</p>
                </li>
              ))}
            </ol>
          )}
          <form
            className="flex flex-col items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (nota.trim() && (await salvar(() => onAdicionarNota(pasta.id, nota)))) setNota("");
            }}
          >
            <textarea className="input-field h-auto py-2" rows={2} maxLength={1000} aria-label="Nova anotação" placeholder="Nova anotação (não pode ser editada depois)" value={nota} onChange={(e) => setNota(e.target.value)} />
            <Botao type="submit" tom="editar" className="px-3" disabled={salvando || !nota.trim()}>
              Adicionar nota
            </Botao>
          </form>
        </section>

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
                <h5 className="section-label mb-2 mt-3 border-t border-morar-divider pt-2 dark:border-white/10">Documentos e pendências</h5>
                <ul className="flex flex-col gap-2">
                  {documentos.map((d) => (
                    <li key={d.id}>
                      <label className="flex items-start gap-2 text-xs text-ink-primary dark:text-white/90">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-morar-primary" checked={baixados.includes(d.id)} onChange={() => alternarDocumento(d.id)} />
                        <span className="min-w-0 break-words">
                          <span className={cn(baixados.includes(d.id) && "text-ink-muted line-through")}>{d.texto}</span>
                          {(d.daObservacao || d.manual) && (
                            <span className="ml-1 whitespace-nowrap rounded bg-morar-tint px-1 text-[10px] font-semibold text-morar-primary dark:bg-white/10 dark:text-brand-300">
                              {d.manual ? "Só deste card" : "Obs. da pasta"}
                            </span>
                          )}
                        </span>
                      </label>
                      {d.removivel && (
                        <button type="button" className="ml-6 text-[11px] text-ink-muted underline" disabled={salvando} onClick={() => salvar(() => onRemoverItem(pasta.id, d.id))}>
                          Retirar item
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <form
              className="mt-3 flex gap-2 border-t border-morar-divider pt-2 dark:border-white/10"
              onSubmit={async (e) => {
                e.preventDefault();
                if (item.trim() && (await salvar(() => onAdicionarItem(pasta.id, item.trim())))) setItem("");
              }}
            >
              <input className="input-field min-w-0 flex-1" aria-label="Novo item só deste card" placeholder="Item só deste card" maxLength={80} value={item} onChange={(e) => setItem(e.target.value)} />
              <Botao type="submit" tom="editar" className="shrink-0 px-3" disabled={salvando || !item.trim()}>
                Adicionar
              </Botao>
            </form>
          </Recolhivel>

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
          <p className="mb-1 text-[11px] text-ink-muted">{daIA ? "Gerada pela IA: leia antes de enviar." : pasta.iaPendente ? "A IA ainda vai preparar este card. Por ora, montada pelas regras." : "Montada automaticamente pelas regras oficiais da etapa."}</p>
          {daIA && !semMudanca && (
            <p role="status" className="mb-1 text-[11px] font-semibold text-status-warning">
              O checklist ou as anotações mudaram depois desta mensagem: gere de novo.
            </p>
          )}
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-morar-field bg-morar-panel p-2 text-xs text-ink-primary dark:bg-white/5 dark:text-white">
            {parametrosProntos ? mensagem : "Carregando os parâmetros comerciais…"}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Botao tom="verde" onClick={copiar} disabled={!parametrosProntos}>
              <Copy size={14} /> Copiar Mensagem
            </Botao>
            {iaDisponivel && (
              <Botao tom="editar" onClick={() => gerar(false)} disabled={gerando}>
                <Sparkles size={14} /> {gerando ? "Gerando…" : "Gerar com IA"}
              </Botao>
            )}
          </div>
          {perguntar && semMudanca && (
            <div role="status" className="mt-2 rounded-md border border-morar-divider bg-morar-soft p-2 text-xs text-ink-primary dark:border-white/10 dark:bg-white/5 dark:text-white">
              <p>Nada mudou desde a última geração: a mensagem acima continua valendo.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Botao tom="editar" className="px-3" onClick={() => setPerguntar(false)}>
                  Usar esta
                </Botao>
                <Botao tom="editar" className="px-3" disabled={gerando} onClick={() => gerar(true)}>
                  Gerar outra mesmo assim
                </Botao>
              </div>
            </div>
          )}
        </section>
      </div>
    </article>
  );
}
