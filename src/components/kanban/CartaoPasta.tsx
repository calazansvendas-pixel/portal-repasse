"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CheckCheck, ChevronDown, Copy, Send, Sparkles } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { HistoricoDeEnvios } from "@/components/kanban/HistoricoDeEnvios";
import { comRodape, modosDaEtapa, preencherPasta } from "@/lib/etapas/mensagens";
import type { Regra } from "@/lib/etapas/regras";
import type { ChecklistDoCard } from "@/lib/kanban/checklist";
import { documentosDaPasta } from "@/lib/kanban/documentos";
import { FORMATO_DA_ACAO, hashConteudo, modoAutomatico } from "@/lib/kanban/iaCard";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { ROTULO_RETORNO, emEspera, esperaVencida, prazoDeEspera } from "@/lib/kanban/espera";
import {
  acaoPorDias,
  alertaDeDias,
  alertasDaPasta,
  dataCurta,
  dataHoraCurta,
  estadoDaMensagem,
  mensagemDaPasta,
  resumoDaLinhaDoTempo,
  textoDaAcao,
  type PastaOperacional,
} from "@/lib/kanban/pastas";
import { atraso, avancoRecente, situacaoDoCard, ultimaPassagem } from "@/lib/kanban/situacao";
import type { Parametros } from "@/lib/parametros";
import type { Geracao } from "@/lib/server/iaCards";
import { avisar } from "@/lib/store/avisos";
import { cn } from "@/lib/utils/cn";
import { LIMITE_MENSAGEM, type MensagemEnviada } from "@/lib/types";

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
  onBaixar: (id: string, documento: string, marcado: boolean) => Promise<string | null>;
  onGerarIA: (id: string, modo: string, falouPorTelefone: boolean, checklist: ChecklistDoCard, forcar: boolean) => Promise<Geracao>;
  onCopiar: (id: string, copia: { modo: string; falouPorTelefone: boolean; origem: "ia" | "regras"; texto: string }) => void;
  /** "Mensagem Enviada": devolve a mensagem de erro, se houver. */
  onEnviar: (id: string, texto: string) => Promise<string | null>;
  onCarregarEnvios: (id: string) => Promise<MensagemEnviada[]>;
  onConcluir: (id: string, resumo: string) => Promise<string | null>;
  onReabrir: (id: string) => Promise<string | null>;
  /** Abas "Aguardando" e "Concluídos": o card abre só com o carimbo, o resto a um clique. */
  resumido: boolean;
  onAdicionarNota: (id: string, texto: string) => Promise<string | null>;
  onAguardar: (id: string, motivo: string) => Promise<string | null>;
  onRetomar: (id: string) => Promise<string | null>;
  onAdicionarItem: (id: string, texto: string) => Promise<string | null>;
  onRemoverItem: (id: string, item: string) => Promise<string | null>;
}

const quando = (iso: string) => dataHoraCurta(iso).replace(" ", " às ");

function MensagemCopiada({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <details className="mt-1">
      <summary className="cursor-pointer font-semibold text-morar-primary dark:text-brand-300">{titulo}</summary>
      <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words">{texto}</p>
    </details>
  );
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

export function CartaoPasta({ pasta, regra, praca, responsavel, parametros, feriados, parametrosProntos, iaDisponivel, onBaixar, onGerarIA, onCopiar, onEnviar, onCarregarEnvios, onAdicionarNota, onAguardar, onRetomar, onAdicionarItem, onRemoverItem, onConcluir, onReabrir, resumido }: Props) {
  const modos = modosDaEtapa(pasta.etapa);
  const [baixados, setBaixados] = useState<string[]>(pasta.checklist?.documentos ?? []);
  // Documento marcado por outra pessoa aparece quando o quadro é relido.
  const gravados = JSON.stringify(pasta.checklist?.documentos ?? []);
  useEffect(() => setBaixados(JSON.parse(gravados)), [gravados]);
  // O que a IA já preparou para o conteúdo atual da pasta.
  const salva = pasta.iaMeta?.hash === hashConteudo(pasta) ? pasta.iaMeta : null;
  const [falou, setFalou] = useState(salva?.falouPorTelefone ?? false);
  const [modo, setModo] = useState(() => salva?.modo ?? modoAutomatico(pasta));
  const [gerada, setGerada] = useState<Geracao | null>(null);
  const [gerando, setGerando] = useState(false);
  // Situação em que a IA não respondeu: o campo recebe o texto das regras.
  const [semResposta, setSemResposta] = useState<string | null>(null);
  const [perguntar, setPerguntar] = useState(false);
  const [nota, setNota] = useState("");
  const [item, setItem] = useState("");
  const [motivo, setMotivo] = useState("");
  const [concluindo, setConcluindo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [verTudo, setVerTudo] = useState(false);
  // Edição à mão do texto, presa à situação em que foi feita.
  const [editado, setEditado] = useState<{ situacao: string; texto: string } | null>(null);
  const [envio, setEnvio] = useState<"nao" | "gravando" | "feito">("nao");
  // Depois de "Mensagem Enviada": atalho para Aguardando Retorno. Só move com o clique.
  const [sugerirAguardo, setSugerirAguardo] = useState(false);

  const aguardando = emEspera(pasta);
  // Venceu com o quadro aberto: já aparece como retorno, antes de o servidor gravar.
  const retorno = esperaVencida(pasta) ? "PRAZO_VENCIDO" : aguardando ? null : (pasta.retornoMotivo ?? null);
  const metaDias = alertaDeDias(pasta, regra);
  const diasNaEtapa = diasUteisEntre(pasta.etapaDesde, new Date(), feriados);
  // O retorno por dias já é dito pela badge dos dias.
  const destaque = retorno && retorno !== "MANUAL" && retorno !== "DIAS_NA_ETAPA";
  const notas = [...(pasta.notasOperacionais ?? [])].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

  /** true = gravou. */
  async function salvar(acao: () => Promise<string | null>) {
    setSalvando(true);
    const erro = await acao();
    setSalvando(false);
    if (erro) avisar(erro);
    return !erro;
  }

  const alertas = alertasDaPasta(pasta, parametros, new Date(), feriados, regra);
  const situacao = situacaoDoCard(pasta, regra, new Date(), feriados);
  const atrasada = situacao === "ATRASADO" ? atraso(pasta, regra, new Date(), feriados) : null;
  const passagem = ultimaPassagem(pasta);
  const avanco = avancoRecente(pasta);
  const feita = situacao === "CONCLUIDO" ? pasta.conclusao! : null;
  const enviada = pasta.ultimaMensagem;
  // O que acabou de ser gerado vale mais que o gravado (que chega com o próximo carregamento).
  const ia: Geracao | null =
    gerada ?? (salva ? { mensagem: pasta.mensagemSugeridaIA ?? "", resumo: salva.resumo, orientacao: pasta.orientacaoIA, origem: "ia", meta: salva } : null);
  // A mensagem gerada só aparece na situação (e no telefone) para os quais foi escrita.
  const daIA = ia?.mensagem && ia.meta && ia.meta.modo === modo && ia.meta.falouPorTelefone === falou ? ia : null;
  const resumo = ia?.resumo.length ? ia.resumo : resumoDaLinhaDoTempo(pasta.historicoImportacoes);
  const historico = [...pasta.historicoImportacoes].sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  const documentos = documentosDaPasta(pasta);
  const separar = <T,>(itens: T[], feito: (item: T) => boolean, nome: (item: T) => string) => ({
    pendentes: itens.filter((i) => !feito(i)).map(nome),
    concluidos: itens.filter(feito).map(nome),
  });
  const documentosDaTela = separar(documentos, (d) => baixados.includes(d.id), (d) => d.texto);
  // O campo nasce em branco: só a IA (a pedido) o preenche. Sem IA, ou se ela falhar, valem as regras.
  const situacaoAtual = `${modo}|${falou}`;
  const pelasRegras = !daIA && (!iaDisponivel || semResposta === situacaoAtual);
  const mensagem = daIA ? comRodape(preencherPasta(daIA.mensagem, pasta), pasta.etapa) : (pelasRegras ? preencherPasta(mensagemDaPasta(regra, pasta, { modo, falouPorTelefone: falou, parametros, documentos: documentosDaTela }), pasta) : "");
  // O que está na caixa: é isto que se copia e se registra.
  const edicao = editado?.situacao === situacaoAtual ? editado.texto : null;
  const texto = edicao ?? mensagem;
  const temTexto = !!texto.trim();
  const outraSituacao = !mensagem && !!ia?.mensagem;
  const totalEnvios = pasta.totalMensagensEnviadas ?? 0;
  const ultimoEnvio = pasta.ultimaMensagemEnviada;
  const total = documentos.length;
  const feitos = documentos.filter((d) => baixados.includes(d.id)).length;

  const estadoAtual = estadoDaMensagem(pasta, regra, {
    documentos: documentosDaTela.pendentes,
    passos: [],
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

  async function gerar(pedirNova: boolean) {
    // "Ação a seguir" no formato antigo: o clique refaz o texto, em vez de devolver o que está gravado.
    const forcar = pedirNova || (!!ia?.meta && ia.meta.formato !== FORMATO_DA_ACAO);
    // Nada mudou: a mensagem em tela já é a resposta, e outra chamada só se a pessoa pedir.
    if (!forcar && semMudanca) return setPerguntar(true);
    setPerguntar(false);
    setGerando(true);
    try {
      const checklist = { documentos: documentosDaTela, passos: { pendentes: [], concluidos: [] } };
      const texto = await onGerarIA(pasta.id, modo, falou, checklist, forcar);
      // Mensagem nova substitui o que tinha sido editado.
      setEditado(null);
      if (texto.origem === "ia") {
        setGerada(texto);
        setSemResposta(null);
      } else {
        setSemResposta(situacaoAtual);
        avisar(texto.limite ? "A IA está ocupada agora: montei pelas regras. Tente de novo em um minuto." : "A IA não respondeu: montei pelas regras.", 4000, "info");
      }
    } catch (e) {
      setSemResposta(situacaoAtual);
      avisar(e instanceof Error ? e.message : "Não foi possível gerar com a IA.");
    } finally {
      setGerando(false);
    }
  }

  async function copiarTexto(conteudo: string) {
    try {
      await navigator.clipboard.writeText(conteudo);
      return true;
    } catch {
      avisar("Não foi possível copiar. Selecione o texto e copie manualmente.");
      return false;
    }
  }

  async function copiar() {
    if (!(await copiarTexto(texto))) return;
    avisar("Mensagem copiada.", 3000, "info");
    onCopiar(pasta.id, { modo, falouPorTelefone: falou, origem: daIA ? "ia" : "regras", texto });
  }

  /** Copia o que está na caixa e só então registra: sem cópia, nada é dado como enviado. */
  async function enviar() {
    setEnvio("gravando");
    if (!(await copiarTexto(texto))) return setEnvio("nao");
    const erro = await onEnviar(pasta.id, texto);
    setEnvio(erro ? "nao" : "feito");
    if (erro) return avisar(`A mensagem foi copiada, mas o envio não foi registrado: ${erro}`);
    avisar("Copiada e registrada como enviada!", 3000, "info");
    setSugerirAguardo(true);
    setTimeout(() => setEnvio("nao"), 3000);
  }

  return (
    <article className={cn("surface-card overflow-hidden", (destaque || metaDias) && "ring-2 ring-status-warning")}>
      <header className="card-header flex flex-col gap-1">
        <p>
          {atrasada ? (
            <span className="badge badge-critico">{atrasada.motivo === "sla" ? `SLA Vencido · ${atrasada.dias}d` : `Parado há ${atrasada.dias}d (meta: ${metaDias}d)`}</span>
          ) : (
            <span className="badge bg-morar-tint text-morar-primary dark:bg-white/10 dark:text-brand-300">
              {feita ? `Concluído por ${feita.porNome || "alguém"} em ${quando(feita.em)}` : aguardando ? `Aguardando desde ${dataCurta(pasta.aguardandoDesde!)}` : "Pendente"}
            </span>
          )}
        </p>
        <h3 className="break-words text-sm font-bold text-ink-primary dark:text-white">{pasta.cliente}</h3>
        <p className="break-words text-xs text-ink-secondary dark:text-white/70">
          Etapa {pasta.etapa}
          {passagem && ` · ${passagem.sentido === "avanco" ? "avançou" : "retornou"} da ${passagem.de} em ${dataCurta(passagem.em)}`}
        </p>
        {pasta.numero && <p className="text-xs text-ink-muted">Pasta nº {pasta.numero}</p>}
        {pasta.corretor && <p className="break-words text-xs text-ink-muted">{pasta.corretor}</p>}
        {ultimoEnvio && (
          <p className="flex items-start gap-1 text-[11px] font-semibold text-morar-primary dark:text-brand-300">
            <CheckCheck size={14} className="shrink-0" />
            <span className="min-w-0 break-words">
              Última mensagem enviada em {quando(ultimoEnvio.em)} por {ultimoEnvio.porNome || "alguém"}
            </span>
          </p>
        )}
        <p className="text-xs font-semibold text-morar-primary dark:text-brand-300">
          {responsavel || "Sem responsável definido"}
          {praca && <span className="font-normal text-ink-muted"> • {praca}</span>}
        </p>
        {(alertas.some((a) => a.id !== "sla") || destaque) && (
          <div className="flex flex-wrap gap-1 pt-1">
            {destaque && <span className={cn("badge", retorno === "PRAZO_VENCIDO" ? "badge-critico" : "badge-alerta")}>{ROTULO_RETORNO[retorno]}</span>}
            {alertas.filter((a) => a.id !== "sla").map((a) => (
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
              Cobrado em {quando(pasta.aguardandoDesde!)}
              {pasta.aguardandoPorNome && ` por ${pasta.aguardandoPorNome}`}
            </p>
            <p>Aguardando até {quando(pasta.aguardandoPrazoEm!)}</p>
            {pasta.aguardandoMotivo && <p className="break-words">Motivo: {pasta.aguardandoMotivo}</p>}
            {enviada?.etapaDesde === pasta.etapaDesde && <MensagemCopiada titulo={`Mensagem copiada em ${quando(enviada.em)}`} texto={preencherPasta(enviada.texto, pasta)} />}
            <div className="mt-2 flex flex-wrap gap-2">
              <Botao tom="editar" className="px-3" disabled={salvando} onClick={() => salvar(() => onRetomar(pasta.id))}>
                Voltar para a fila
              </Botao>
              <button type="button" className="btn-primary" disabled={salvando} onClick={() => salvar(() => onConcluir(pasta.id, pasta.aguardandoMotivo ?? ""))}>
                Concluir ação
              </button>
            </div>
          </section>
        ) : feita ? (
          <section className="rounded-md border border-morar-divider bg-morar-soft p-2 text-xs text-ink-primary dark:border-white/10 dark:bg-white/5 dark:text-white">
            <h4 className="section-label mb-1">Ação concluída</h4>
            <p>
              {feita.porNome || "Sem nome"} em {quando(feita.em)}, na etapa {feita.etapaCodigo}
            </p>
            {feita.resumo && <p className="break-words">O que foi feito: {feita.resumo}</p>}
            {feita.mensagem && <MensagemCopiada titulo="Mensagem copiada para envio" texto={preencherPasta(feita.mensagem, pasta)} />}
            <Botao tom="editar" className="mt-2 px-3" disabled={salvando} onClick={() => salvar(() => onReabrir(pasta.id))}>
              Reabrir para a fila
            </Botao>
          </section>
        ) : concluindo ? (
          <div className="flex flex-col gap-2">
            <input className="input-field" aria-label="O que foi feito (opcional)" placeholder="O que foi feito (opcional)" maxLength={140} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <p className="text-[11px] text-ink-muted">
              Aguardar retorno: volta para a fila em {prazoDeEspera(pasta.etapa, new Date().toISOString(), undefined, regra).dias} dia(s) útil(eis). Concluir: a ação está feita. Nos dois casos, novidade na planilha traz o card de volta.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" disabled={salvando} onClick={async () => (await salvar(() => onAguardar(pasta.id, motivo))) && setConcluindo(false)}>
                {salvando ? "Salvando…" : "Aguardar retorno"}
              </button>
              <button type="button" className="btn-primary" disabled={salvando} onClick={async () => (await salvar(() => onConcluir(pasta.id, motivo))) && setConcluindo(false)}>
                Concluir ação
              </button>
              <Botao tom="editar" className="px-3" disabled={salvando} onClick={() => setConcluindo(false)}>
                Cancelar
              </Botao>
            </div>
          </div>
        ) : (
          // Tom suave, para não se confundir com a barra da etapa.
          <button
            type="button"
            className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-[8px] border border-morar-primary/30 bg-morar-tint px-4 py-1 text-[13px] font-semibold text-morar-hover transition-colors hover:border-morar-primary/60 hover:bg-morar-soft dark:border-white/20 dark:bg-white/10 dark:text-brand-300"
            onClick={() => setConcluindo(true)}
          >
            Concluir ação / Colocar em Aguardando
          </button>
        )}

        {resumido && avanco && (
          <section className="rounded-md border border-morar-divider bg-morar-soft p-2 text-xs text-ink-primary dark:border-white/10 dark:bg-white/5 dark:text-white">
            <h4 className="section-label mb-1">Avançou de etapa</h4>
            <p className="break-words">
              Da {avanco.de} para {avanco.para} em {quando(avanco.em)}
              {avanco.porNome && `, na planilha importada por ${avanco.porNome}`}
            </p>
            {enviada && enviada.etapaDesde !== pasta.etapaDesde && <MensagemCopiada titulo={`Mensagem copiada por ${enviada.porNome || "alguém"} na etapa ${enviada.etapaCodigo}`} texto={preencherPasta(enviada.texto, pasta)} />}
          </section>
        )}

        {resumido && (
          <Botao tom="editar" className="px-3" aria-expanded={verTudo} onClick={() => setVerTudo((v) => !v)}>
            {verTudo ? "Ocultar histórico" : "Ver histórico completo"}
          </Botao>
        )}

        {/* Recolhido só esconde: o que foi digitado continua. */}
        <div className={cn("flex flex-col gap-3", resumido && !verTudo && "hidden")}>
        <section>
          <div className={cn("rounded-md bg-morar-soft p-2 dark:bg-white/5", feita && "hidden")}>
            <h4 className="section-label mb-1">Ação a seguir</h4>
            <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-ink-primary dark:text-white/90">
              {metaDias ? acaoPorDias(responsavel, pasta.cliente, pasta.etapa, diasNaEtapa, metaDias) : textoDaAcao(ia?.meta?.formato === FORMATO_DA_ACAO ? ia.orientacao : undefined, total - feitos, responsavel, pasta.cliente, pasta.etapa)}
            </p>
          </div>
          {alertas
            .filter((a) => a.id !== "meta080")
            .map((a) => (
              <p key={a.id} className="mt-1 text-[11px] text-ink-muted">
                {a.detalhe}
              </p>
            ))}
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

        {/* Sem item, não há lista nem contador: resta só incluir um à mão. */}
        <Recolhivel titulo={total ? `Checklist (${feitos}/${total})` : "Adicionar item ao checklist"}>
            {documentos.length > 0 && (
              <>
                <h5 className="section-label mb-2">Documentos e pendências</h5>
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
              className={cn("flex gap-2", total > 0 && "mt-3 border-t border-morar-divider pt-2 dark:border-white/10")}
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
          {mensagem && <p className="mb-1 text-[11px] text-ink-muted">{daIA ? "Gerada pela IA: leia antes de enviar." : "Montada pelas regras oficiais da etapa: leia antes de enviar."}</p>}
          {daIA && !semMudanca && (
            <p role="status" className="mb-1 text-[11px] font-semibold text-status-warning">
              O checklist ou as anotações mudaram depois desta mensagem: gere de novo.
            </p>
          )}
          <textarea
            className="input-field h-auto resize-y py-2 leading-relaxed"
            rows={temTexto ? 8 : 3}
            maxLength={LIMITE_MENSAGEM}
            aria-label="Mensagem para o corretor"
            disabled={!parametrosProntos}
            value={parametrosProntos ? texto : ""}
            placeholder={
              !parametrosProntos
                ? "Carregando os parâmetros comerciais…"
                : outraSituacao
                  ? "A situação mudou (telefone ou lançamento): clique em 'Gerar com IA' para montar a mensagem de novo."
                  : "Confira o checklist e o histórico acima e clique em 'Gerar com IA' para montar a cobrança ao corretor…"
            }
            onChange={(e) => setEditado({ situacao: situacaoAtual, texto: e.target.value })}
          />
          {edicao !== null && (
            <p className="mt-1 text-[11px] text-ink-muted">
              Texto editado por você.{" "}
              <button type="button" className="underline" onClick={() => setEditado(null)}>
                Desfazer edições
              </button>
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Botao tom={temTexto ? "verde" : "editar"} className="px-3 disabled:bg-morar-panel disabled:opacity-50 dark:disabled:bg-white/5" onClick={enviar} disabled={!parametrosProntos || !temTexto || envio === "gravando"}>
              <Send size={14} /> {envio === "gravando" ? "Registrando…" : "Mensagem Enviada"}
            </Botao>
            <Botao tom="editar" className="px-3 disabled:opacity-50" onClick={copiar} disabled={!parametrosProntos || !temTexto}>
              <Copy size={14} /> Copiar Mensagem
            </Botao>
            {iaDisponivel && (
              <Botao tom={temTexto ? "editar" : "verde"} className="px-3" onClick={() => gerar(false)} disabled={gerando || !parametrosProntos}>
                <Sparkles size={14} /> {gerando ? "Gerando…" : "Gerar com IA"}
              </Botao>
            )}
          </div>
          {envio === "feito" && (
            <p role="status" className="mt-1 text-[11px] font-semibold text-morar-primary dark:text-brand-300">
              Copiada e registrada como enviada!
            </p>
          )}
          {sugerirAguardo && !aguardando && !feita && (
            <div role="status" className="mt-2 flex flex-col gap-2 rounded-md border border-morar-divider bg-morar-soft p-2 text-xs text-ink-primary dark:border-white/10 dark:bg-white/5 dark:text-white">
              <p className="font-semibold">Colocar em Aguardando Retorno?</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary min-h-[44px] px-3"
                  disabled={salvando}
                  onClick={async () => (await salvar(() => onAguardar(pasta.id, "Mensagem enviada ao corretor"))) && setSugerirAguardo(false)}
                >
                  {salvando ? "Salvando…" : "Sim, aguardar retorno"}
                </button>
                <Botao tom="editar" className="min-h-[44px] px-3" disabled={salvando} onClick={() => setSugerirAguardo(false)}>
                  Agora não
                </Botao>
              </div>
            </div>
          )}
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
          {totalEnvios > 0 && (
            <div className="mt-2">
              <HistoricoDeEnvios
                id={pasta.id}
                total={totalEnvios}
                carregar={onCarregarEnvios}
                quando={quando}
                onCopiar={async (t) => (await copiarTexto(t)) && avisar("Mensagem copiada.", 3000, "info")}
              />
            </div>
          )}
        </section>
        </div>
      </div>
    </article>
  );
}
