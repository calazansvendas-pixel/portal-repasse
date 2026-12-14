"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Copy, Plus, RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import { Botao, Rotulo } from "@/components/admin/ui";
import { ModalCopiarMensagem } from "@/components/etapas/ModalCopiarMensagem";
import { CARGOS_REGRA, DESTINOS_ESPECIAIS, ETAPAS_26, etapaDoCatalogo, nomeDoCargoRegra, rotuloDaEtapa, type CargoRegra } from "@/lib/etapas/catalogo";
import { modosDaEtapa } from "@/lib/etapas/mensagens";
import { DIAS_ALERTA_PADRAO, LIMITE_VOLUME_PADRAO, MENSAGEM_CONFLITO, ORIGEM_SUGERIDA, cardNoMesmoEscopo, chaveNome, ehGeral, etapaParaRevisar, gatilhos, migrarGatilhos, mensagemDuplicado, montarPainel, restaurarSalvo, rotuloDoCard, slaDaRegra, type DadosRegra, type Regra } from "@/lib/etapas/regras";
import type { Colaborador, ResultadoSalvar } from "@/lib/hooks/useRegrasEtapas";
import { avisar } from "@/lib/store/avisos";
import { formatDateTimeBR } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

const SELETOR = "input-field";
const AREA = "input-field min-h-[240px] flex-1 resize-y";
const TITULO = "section-label mb-2 flex min-h-[36px] items-center";
const BLOCO = "flex min-w-0 flex-col gap-3 rounded-md border border-morar-divider p-3 dark:border-white/10";

interface Props {
  regra: Regra;
  /** Os cards gravados (e o principal) desta etapa, para barrar praça e produto repetidos. */
  cards: Regra[];
  onNovoCard: (codigo: string) => void;
  colaboradores: Colaborador[];
  pracas: string[];
  produtos: string[];
  onSalvar: (dados: DadosRegra, idOriginal: string, versaoEsperada: string | null) => Promise<ResultadoSalvar>;
  onRemover: (id: string) => Promise<string | null>;
  onRecarregar: () => Promise<Regra[] | null>;
  aberto: boolean;
  onAlternar: () => void;
}

// O SLA entra sempre no rascunho (0 = sem SLA), para o campo mostrar o valor em vigor.
const dadosDa = ({ id: _id, ultimaAlteracao: _log, ...dados }: Regra): DadosRegra => ({ ...(migrarGatilhos(dados) as DadosRegra), slaDiasUteis: slaDaRegra(dados) ?? 0 });
const versaoDa = (r: Regra) => r.ultimaAlteracao?.em ?? "";

/** Mantém na lista o valor gravado mesmo que ele tenha saído do cadastro. */
const comAtual = (opcoes: string[], atual: string) =>
  atual && !opcoes.some((o) => chaveNome(o) === chaveNome(atual)) ? [...opcoes, atual] : opcoes;

export function CartaoRegraEtapa({ regra, cards, onNovoCard, colaboradores, pracas, produtos, onSalvar, onRemover, onRecarregar, aberto, onAlternar }: Props) {
  const etapa = etapaDoCatalogo(regra.codigo)!;
  const modos = modosDaEtapa(regra.codigo);
  // `base` é a versão gravada sobre a qual o rascunho foi escrito; `regra` é a última que chegou.
  const [base, setBase] = useState(regra);
  const [rascunho, setRascunho] = useState<DadosRegra>(() => dadosDa(regra));
  const [conflito, setConflito] = useState<string | null>(null);
  const [modo, setModo] = useState(modos[0].id);
  const [ocupado, setOcupado] = useState(false);
  const [copiando, setCopiando] = useState(false);
  const mudar = (campos: Partial<DadosRegra>) => setRascunho((r) => ({ ...r, ...campos }));
  const log = base.ultimaAlteracao;
  const mensagem = rascunho.mensagens[modo] ?? "";

  const adicional = regra.id !== regra.codigo;
  const novo = adicional && !base.ultimaAlteracao;
  const repetido = !!cardNoMesmoEscopo(cards, rascunho, base.id);
  // Sem nenhum card Todas/Todos, as demais praças e produtos caem no texto do catálogo.
  const g = gatilhos(rascunho);
  const invalido = (ligado: boolean | undefined, v: number | undefined) => !!ligado && !(Number.isInteger(v) && v! >= 1);
  const sla = slaDaRegra(rascunho);
  const slaInvalido = !(Number.isInteger(rascunho.slaDiasUteis) && rascunho.slaDiasUteis! >= 0 && rascunho.slaDiasUteis! <= 999);
  const corpo = `card-${regra.id}`;
  const numeroInvalido = slaInvalido || invalido(rascunho.alertarPorDias, rascunho.diasParaAlerta) || invalido(rascunho.alertarPorVolume, rascunho.limiteVolume);
  const semGeral = !ehGeral(rascunho) && !cards.some((c) => c.id !== base.id && ehGeral(c));
  const artigo = useRef<HTMLElement>(null);
  const eraNovo = useRef(novo);

  // O card recém-criado aparece na tela.
  useEffect(() => {
    if (eraNovo.current) artigo.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const alterado = JSON.stringify(rascunho) !== JSON.stringify(dadosDa(base));
  const chegouMaisNova = versaoDa(regra) > versaoDa(base);
  const alertaDeConflito = conflito ?? (chegouMaisNova && alterado && !ocupado ? MENSAGEM_CONFLITO : null);

  function adotar(nova: Regra) {
    setBase(nova);
    setRascunho(dadosDa(nova));
    setConflito(null);
  }

  // Sem nada digitado, o card acompanha o que outra pessoa salvou; com rascunho, só avisa.
  useEffect(() => {
    if (!chegouMaisNova || alterado || ocupado) return;
    setBase(regra);
    setRascunho(dadosDa(regra));
    setConflito(null);
  }, [regra, chegouMaisNova, alterado, ocupado]);

  // Fechar ou recarregar a aba com texto não salvo pede confirmação do navegador.
  useEffect(() => {
    if (!alterado) return;
    const confirmarSaida = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmarSaida);
    return () => window.removeEventListener("beforeunload", confirmarSaida);
  }, [alterado]);

  async function salvar() {
    setOcupado(true);
    const resultado = await onSalvar(rascunho, base.id, base.ultimaAlteracao?.em ?? null);
    setOcupado(false);
    if ("erro" in resultado) return resultado.conflito ? setConflito(resultado.erro) : avisar(resultado.erro);
    avisar(`Regra da etapa ${base.codigo} salva.`, 4000, "info");
    adotar(resultado.regra);
  }

  async function recarregarVersao() {
    if (alterado && !window.confirm("O que você digitou neste card será substituído pela versão salva. Continuar?")) return;
    setOcupado(true);
    const lista = await onRecarregar();
    setOcupado(false);
    if (!lista) return avisar("Não foi possível recarregar. Tente novamente.");
    // Um card que a outra pessoa excluiu some da lista, e o card sai da tela sozinho.
    const atual = montarPainel(lista).find((r) => r.id === base.id);
    if (atual) adotar(atual);
  }

  async function excluirEtapa() {
    if (!window.confirm(`Excluir a etapa ${rotuloDaEtapa(regra.codigo)}? Use quando ela surgiu por erro de digitação em uma planilha.`)) return;
    setOcupado(true);
    const erro = await onRemover(regra.codigo);
    setOcupado(false);
    if (erro) avisar(erro, 8000);
  }

  async function restaurar() {
    if (!window.confirm("Voltar a Regra do Gestor e as mensagens ao último salvo? O que você editou e não salvou será descartado.")) return;
    setOcupado(true);
    const lista = await onRecarregar();
    setOcupado(false);
    const atual = lista && montarPainel(lista).find((r) => r.id === base.id);
    // Outra pessoa salvou depois: o último salvo é o dela, com o card inteiro.
    if (atual && versaoDa(atual) > versaoDa(base)) return adotar(atual);
    setRascunho((r) => restaurarSalvo(r, dadosDa(base)));
  }

  async function remover() {
    const pergunta = novo ? "Descartar este card ainda não salvo?" : "Excluir este card? As pastas desse recorte passam a seguir o card mais específico que restar.";
    if (!window.confirm(pergunta)) return;
    setOcupado(true);
    const erro = await onRemover(regra.id);
    setOcupado(false);
    if (erro) avisar(erro);
  }

  const marcar = (rotulo: string, ligado: boolean, aoMudar: (v: boolean) => void) => (
    <label className="flex items-start gap-2 text-[13px] text-ink-primary dark:text-white">
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-morar-primary" checked={ligado} onChange={(e) => aoMudar(e.target.checked)} />
      <span>{rotulo}</span>
    </label>
  );

  const numero = (rotulo: string, valor: number | undefined, max: number, aoMudar: (v: number) => void) => (
    <label className="block">
      <Rotulo>{rotulo}</Rotulo>
      <input type="number" inputMode="numeric" min={1} max={max} className={SELETOR} value={valor || ""} onChange={(e) => aoMudar(Number(e.target.value))} />
    </label>
  );

  const pessoa = (rotulo: string, uid: string | undefined, nome: string | undefined, aoMudar: (uid: string, nome: string) => void) => (
    <label className="block min-w-0">
      <Rotulo>{rotulo}</Rotulo>
      <select className={cn(SELETOR, uid && "input-destaque")} value={uid ?? ""} onChange={(e) => aoMudar(e.target.value, colaboradores.find((x) => x.uid === e.target.value)?.nome ?? "")}>
        <option value="">Mesmo colaborador da etapa</option>
        {uid && !colaboradores.some((x) => x.uid === uid) && <option value={uid}>{nome} (inativo)</option>}
        {colaboradores.map((x) => (
          <option key={x.uid} value={x.uid}>
            {x.nome} · {x.cargo}
          </option>
        ))}
      </select>
    </label>
  );

  const seletorDeEtapa = (rotulo: string, valor: string, aoMudar: (v: string) => void, destacar = false) => (
    <label className="block min-w-0">
      <Rotulo>{rotulo}</Rotulo>
      <select className={cn(SELETOR, destacar && valor && "input-destaque")} value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">Nenhum / Encerramento</option>
        {ETAPAS_26.map((x) => (
          <option key={x.codigo} value={x.codigo}>
            {rotuloDaEtapa(x.codigo)}
          </option>
        ))}
        {DESTINOS_ESPECIAIS.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <article ref={artigo} className="surface-card scroll-mt-4 overflow-hidden">
      <header className={cn("card-header flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between", !aberto && "border-b-0")}>
        <div className="flex min-w-0 flex-col items-start gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="rounded-full bg-morar-primary px-3 py-1 text-xs font-semibold text-white">{rotuloDaEtapa(regra.codigo)}</h2>
          <span className={cn("badge", sla ? "badge-alerta" : "border-morar-field bg-white text-[#5A6560]")}>
            {sla ? `SLA ${sla} ${sla === 1 ? "dia útil" : "dias úteis"}` : "Sem SLA"}
          </span>
          {etapaParaRevisar(base) && <span className="badge badge-alerta">Etapa nova · Revisar regra</span>}
          {regra.codigo === "0.80" && (
            <span className="badge badge-critico">META: ZERAR 0.80</span>
          )}
          <span className="rounded-full bg-status-info/10 px-2 py-1 text-[11px] font-bold text-status-info">{rotuloDoCard(regra)}</span>
          {alterado && !aberto && <span className="badge badge-alerta">Alterações não salvas</span>}
        </div>
          {base.origem === ORIGEM_SUGERIDA ? (
            <span className="rounded-full bg-status-info/10 px-2 py-1 text-[11px] font-bold text-status-info">Sugerida pela IA · pode ajustar</span>
          ) : log ? (
            <span className="rounded-full bg-status-success/10 px-2 py-1 text-[11px] font-bold text-status-success">
              Salvo {formatDateTimeBR(log.em)} · {log.porNome}
            </span>
          ) : (
            <span className="rounded-full bg-surface-soft px-2 py-1 text-[11px] font-bold text-ink-muted dark:bg-white/10">{novo ? "Novo card (não salvo)" : "Sugestão padrão (não salva)"}</span>
          )}
        </div>
        <Botao tom="editar" className="shrink-0 self-start px-3 sm:self-center" aria-expanded={aberto} aria-controls={corpo} onClick={onAlternar}>
          <ChevronDown size={14} className={cn("transition-transform", aberto && "rotate-180")} /> {aberto ? "Recolher" : "Expandir"}
        </Botao>
      </header>

      {/* Escondido em vez de desmontado: recolher não descarta o que está sendo digitado. */}
      <div id={corpo} className={aberto ? "flex flex-col gap-4 p-4 sm:p-5" : "hidden"}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {seletorDeEtapa("Próxima etapa", rascunho.proximaEtapa, (v) => mudar({ proximaEtapa: v }), true)}
        {seletorDeEtapa("Se não continuar", rascunho.seNaoContinuar, (v) => mudar({ seNaoContinuar: v }))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block">
          <Rotulo>Cargo</Rotulo>
          <select className={SELETOR} value={rascunho.cargo} onChange={(e) => mudar({ cargo: e.target.value as CargoRegra })}>
            {CARGOS_REGRA.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <Rotulo>Colaborador</Rotulo>
          <select
            className={cn(SELETOR, rascunho.colaboradorId && "input-destaque")}
            value={rascunho.colaboradorId}
            onChange={(e) => mudar({ colaboradorId: e.target.value, colaboradorNome: colaboradores.find((c) => c.uid === e.target.value)?.nome ?? "" })}
          >
            <option value="">Fila do cargo (sem pessoa fixa)</option>
            {rascunho.colaboradorId && !colaboradores.some((c) => c.uid === rascunho.colaboradorId) && (
              <option value={rascunho.colaboradorId}>{rascunho.colaboradorNome} (inativo)</option>
            )}
            {colaboradores.map((c) => (
              <option key={c.uid} value={c.uid}>
                {c.nome} · {c.cargo}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <Rotulo>Praça</Rotulo>
          <select className={SELETOR} value={rascunho.praca} onChange={(e) => mudar({ praca: e.target.value })}>
            <option value="">Todas</option>
            {comAtual(pracas, rascunho.praca).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <Rotulo>Produto</Rotulo>
          <select className={SELETOR} value={rascunho.produto} onChange={(e) => mudar({ produto: e.target.value })}>
            <option value="">Todos</option>
            {comAtual(produtos, rascunho.produto).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <Rotulo>SLA da etapa (dias úteis)</Rotulo>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            className={SELETOR}
            placeholder="Sem SLA"
            value={rascunho.slaDiasUteis || ""}
            onChange={(e) => mudar({ slaDiasUteis: Number(e.target.value) })}
          />
        </label>
      </div>

      <fieldset className="min-w-0">
        <legend className="section-label mb-2">Quando esta etapa gera card na Fila Kanban</legend>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className={BLOCO}>
            <h3 className="section-label">A) Na entrada da etapa</h3>
            {marcar("Gerar card individual assim que a pasta entrar na etapa", g.naEntrada, (ligado) => mudar({ cardNaEntrada: ligado ? undefined : false }))}
          </div>
          <div className={BLOCO}>
            <h3 className="section-label">B) Por tempo parado (dias na etapa)</h3>
            {marcar("Acionar quando atingir X dias na etapa", !!rascunho.alertarPorDias, (ligado) =>
              mudar(
                ligado
                  ? { alertarPorDias: true, diasParaAlerta: base.diasParaAlerta ?? DIAS_ALERTA_PADRAO, responsavelAlertaDias: base.responsavelAlertaDias ?? "", responsavelAlertaDiasNome: base.responsavelAlertaDiasNome ?? "" }
                  : { alertarPorDias: undefined, diasParaAlerta: undefined, responsavelAlertaDias: undefined, responsavelAlertaDiasNome: undefined }
              )
            )}
            {rascunho.alertarPorDias && (
              <>
                {numero("Dias úteis na etapa (repete a cada ciclo)", rascunho.diasParaAlerta, 999, (v) => mudar({ diasParaAlerta: v }))}
                {pessoa("Responsável pelo alerta de dias", rascunho.responsavelAlertaDias, rascunho.responsavelAlertaDiasNome, (uid, nome) => mudar({ responsavelAlertaDias: uid, responsavelAlertaDiasNome: nome }))}
              </>
            )}
          </div>
          <div className={BLOCO}>
            <h3 className="section-label">C) Por volume acumulado (lote)</h3>
            {marcar("Gerar card resumo quando acumular mais de X pastas", !!rascunho.alertarPorVolume, (ligado) =>
              mudar(
                ligado
                  ? { alertarPorVolume: true, limiteVolume: base.limiteVolume ?? LIMITE_VOLUME_PADRAO, responsavelAlertaVolume: base.responsavelAlertaVolume ?? "", responsavelAlertaVolumeNome: base.responsavelAlertaVolumeNome ?? "" }
                  : { alertarPorVolume: undefined, limiteVolume: undefined, responsavelAlertaVolume: undefined, responsavelAlertaVolumeNome: undefined }
              )
            )}
            {rascunho.alertarPorVolume && (
              <>
                {numero("Limite de pastas", rascunho.limiteVolume, 9999, (v) => mudar({ limiteVolume: v }))}
                {pessoa("Responsável pelo alerta de volume", rascunho.responsavelAlertaVolume, rascunho.responsavelAlertaVolumeNome, (uid, nome) => mudar({ responsavelAlertaVolume: uid, responsavelAlertaVolumeNome: nome }))}
              </>
            )}
          </div>
        </div>
        {!g.naEntrada && !rascunho.alertarPorDias && !rascunho.alertarPorVolume && (
          <p role="alert" className="mt-2 rounded-md bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
            Com os três desligados, as pastas desta etapa nunca viram card na Fila Kanban.
          </p>
        )}
      </fieldset>

      {repetido && (
        <p role="alert" className="rounded-md border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
          {mensagemDuplicado(rascunho)}
        </p>
      )}
      {semGeral && !repetido && (
        <p className="rounded-md bg-status-info/10 px-3 py-2 text-xs text-status-info">
          Nenhum card desta etapa vale para Todas as praças e Todos os produtos: fora dos recortes criados, vale o texto padrão do catálogo, sem pessoa fixa.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <label className="flex flex-1 flex-col">
            <span className={TITULO}>1. O que o colaborador faz ({nomeDoCargoRegra(rascunho.cargo)}) · Regra do Gestor</span>
            <textarea className={AREA} value={rascunho.acao} onChange={(e) => mudar({ acao: e.target.value })} />
          </label>
        </div>
        <div className="flex flex-col">
          <div className="mb-2 flex min-h-[36px] flex-wrap items-center justify-between gap-2">
            <span className="section-label">2. O que falar para o corretor (Modelo / Diretriz)</span>
            {modos.length > 1 && (
              <div role="group" aria-label="Modo da mensagem" className="flex gap-1">
                {modos.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={modo === m.id}
                    onClick={() => setModo(m.id)}
                    className={cn("pill", modo === m.id ? "pill-ativa" : "pill-inativa")}
                  >
                    {m.nome}
                  </button>
                ))}
              </div>
            )}
          </div>
          <textarea
            aria-label="O que falar para o corretor"
            className={AREA}
            value={mensagem}
            onChange={(e) => mudar({ mensagens: { ...rascunho.mensagens, [modo]: e.target.value } })}
          />
        </div>
      </div>

      {alertaDeConflito && (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-md border border-status-danger/30 bg-status-danger/10 p-3 text-xs text-status-danger sm:flex-row sm:items-center sm:justify-between">
          <p>{alertaDeConflito} O seu texto continua no card: copie o que quiser aproveitar antes de recarregar.</p>
          <Botao tom="editar" onClick={recarregarVersao} disabled={ocupado} className="shrink-0">
            <RefreshCw size={14} /> Recarregar versão atual
          </Botao>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {alterado && <span className="mr-auto text-xs font-semibold text-status-warning">Alterações não salvas</span>}
        {etapaParaRevisar(base) && (
          <Botao tom="editar" onClick={excluirEtapa} disabled={ocupado}>
            <Trash2 size={14} /> Excluir etapa
          </Botao>
        )}
        <Botao tom="editar" onClick={() => onNovoCard(regra.codigo)}>
          <Plus size={14} /> Novo card para esta etapa
        </Botao>
        <Botao tom="editar" onClick={restaurar} disabled={ocupado}>
          <RotateCcw size={14} /> Restaurar padrão
        </Botao>
        <Botao tom="editar" onClick={() => setCopiando(true)} disabled={!mensagem}>
          <Copy size={14} /> Copiar Mensagem
        </Botao>
        <Botao tom="verde" onClick={salvar} disabled={ocupado || repetido || numeroInvalido}>
          <Save size={14} /> {ocupado ? "Salvando…" : "Salvar Card"}
        </Botao>
      </div>

      </div>

      <footer className={aberto ? "card-footer flex flex-wrap items-center justify-between gap-2" : "hidden"}>
        <p className="min-w-0">
          {log ? `Última alteração: ${log.porNome}, ${formatDateTimeBR(log.em)} — ${log.resumo}` : "Nenhuma alteração registrada."}
        </p>
        {adicional && (
          <button type="button" onClick={remover} disabled={ocupado} className="inline-flex items-center gap-1 font-semibold hover:text-status-danger">
            <Trash2 size={13} /> Excluir card
          </button>
        )}
      </footer>

      {copiando && (
        <ModalCopiarMensagem
          codigo={regra.codigo}
          modelo={mensagem}
          produtoInicial={rascunho.produto}
          produtos={produtos}
          onClose={() => setCopiando(false)}
        />
      )}
    </article>
  );
}
