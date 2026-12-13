"use client";

import { useEffect, useState } from "react";
import { Copy, RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import { Botao, Rotulo } from "@/components/admin/ui";
import { ModalCopiarMensagem } from "@/components/etapas/ModalCopiarMensagem";
import { CARGOS_REGRA, DESTINOS_ESPECIAIS, ETAPAS_26, etapaDoCatalogo, nomeDoCargoRegra, rotuloDaEtapa, type CargoRegra } from "@/lib/etapas/catalogo";
import { modosDaEtapa } from "@/lib/etapas/mensagens";
import { MENSAGEM_CONFLITO, ORIGEM_SUGERIDA, chaveNome, ehGeral, idDaRegra, montarPainel, regraPadrao, type DadosRegra, type Regra } from "@/lib/etapas/regras";
import type { Colaborador, ResultadoSalvar } from "@/lib/hooks/useRegrasEtapas";
import { avisar } from "@/lib/store/avisos";
import { formatDateTimeBR } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

const SELETOR = "input-field";
const AREA = "input-field min-h-[195px] flex-1 resize-y";

interface Props {
  regra: Regra;
  colaboradores: Colaborador[];
  pracas: string[];
  produtos: string[];
  onSalvar: (dados: DadosRegra, idOriginal: string, versaoEsperada: string | null) => Promise<ResultadoSalvar>;
  onRemover: (id: string) => Promise<string | null>;
  onRecarregar: () => Promise<Regra[] | null>;
}

const dadosDa = ({ id: _id, ultimaAlteracao: _log, ...dados }: Regra): DadosRegra => dados;
const versaoDa = (r: Regra) => r.ultimaAlteracao?.em ?? "";

/** Mantém na lista o valor gravado mesmo que ele tenha saído do cadastro. */
const comAtual = (opcoes: string[], atual: string) =>
  atual && !opcoes.some((o) => chaveNome(o) === chaveNome(atual)) ? [...opcoes, atual] : opcoes;

export function CartaoRegraEtapa({ regra, colaboradores, pracas, produtos, onSalvar, onRemover, onRecarregar }: Props) {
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

  const idDestino = idDaRegra(rascunho.codigo, rascunho.praca, rascunho.produto);
  const mudouEscopo = idDestino !== base.id;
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
    if (resultado.regra.id === base.id) adotar(resultado.regra);
    // A regra geral continua como estava quando o salvamento criou uma exceção.
    else if (ehGeral(base)) adotar(base);
  }

  async function recarregarVersao() {
    if (alterado && !window.confirm("O que você digitou neste card será substituído pela versão salva. Continuar?")) return;
    setOcupado(true);
    const lista = await onRecarregar();
    setOcupado(false);
    if (!lista) return avisar("Não foi possível recarregar. Tente novamente.");
    // Uma exceção que a outra pessoa removeu some da lista, e o card sai da tela sozinho.
    const atual = montarPainel(lista).find((r) => r.id === base.id);
    if (atual) adotar(atual);
  }

  function restaurar() {
    const padrao = regraPadrao(regra.codigo);
    mudar({ acao: padrao.acao, mensagens: padrao.mensagens });
  }

  async function remover() {
    if (!window.confirm("Remover esta exceção? A etapa volta a seguir a regra geral nesses casos.")) return;
    setOcupado(true);
    const erro = await onRemover(regra.id);
    setOcupado(false);
    if (erro) avisar(erro);
  }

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
    <article className="surface-card overflow-hidden">
      <header className="card-header flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="rounded-full bg-morar-primary px-3 py-1 text-xs font-semibold text-white">{rotuloDaEtapa(regra.codigo)}</h2>
          <span className={cn("badge", etapa.slaDias ? "badge-alerta" : "border-morar-field bg-white text-[#5A6560]")}>
            {etapa.slaDias ? `SLA ${etapa.slaDias} ${etapa.slaDias === 1 ? "dia útil" : "dias úteis"}` : "Sem SLA"}
          </span>
          {regra.codigo === "0.80" && (
            <span className="badge badge-critico">META: ZERAR 0.80</span>
          )}
          {!ehGeral(regra) && (
            <span className="rounded-full bg-status-info/10 px-2 py-1 text-[11px] font-bold text-status-info">
              Exceção: {[regra.produto, regra.praca].filter(Boolean).join(" · ")}
            </span>
          )}
          {base.origem === ORIGEM_SUGERIDA ? (
            <span className="rounded-full bg-status-info/10 px-2 py-1 text-[11px] font-bold text-status-info">Sugerida pela IA · pode ajustar</span>
          ) : log ? (
            <span className="rounded-full bg-status-success/10 px-2 py-1 text-[11px] font-bold text-status-success">
              Salvo {formatDateTimeBR(log.em)} · {log.porNome}
            </span>
          ) : (
            <span className="rounded-full bg-surface-soft px-2 py-1 text-[11px] font-bold text-ink-muted dark:bg-white/10">Sugestão padrão (não salva)</span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:w-[540px] xl:shrink-0">
          {seletorDeEtapa("Próxima etapa", rascunho.proximaEtapa, (v) => mudar({ proximaEtapa: v }), true)}
          {seletorDeEtapa("Se não continuar", rascunho.seNaoContinuar, (v) => mudar({ seNaoContinuar: v }))}
        </div>
      </header>

      <div className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
      </div>

      {mudouEscopo && (
        <p className="rounded-md bg-status-info/10 px-3 py-2 text-xs text-status-info">
          {ehGeral(regra)
            ? "Ao salvar, será criada uma exceção para essa praça/produto. A regra geral continua como está."
            : "Ao salvar, esta exceção passa a valer para a nova praça/produto."}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <label className="flex flex-col">
          <span className="section-label mb-2 flex min-h-[36px] items-center">
            1. O que o colaborador faz ({nomeDoCargoRegra(rascunho.cargo)})
          </span>
          <textarea className={AREA} value={rascunho.acao} onChange={(e) => mudar({ acao: e.target.value })} />
        </label>
        <div className="flex flex-col">
          <div className="mb-2 flex min-h-[36px] flex-wrap items-center justify-between gap-2">
            <span className="section-label">2. O que falar para o corretor (Sugestão IA)</span>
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
        <Botao tom="editar" onClick={restaurar} disabled={ocupado}>
          <RotateCcw size={14} /> Restaurar sugestão IA
        </Botao>
        <Botao tom="editar" onClick={() => setCopiando(true)} disabled={!mensagem}>
          <Copy size={14} /> Copiar Mensagem
        </Botao>
        <Botao tom="verde" onClick={salvar} disabled={ocupado}>
          <Save size={14} /> {ocupado ? "Salvando…" : "Salvar Card"}
        </Botao>
      </div>

      </div>

      <footer className="card-footer flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0">
          {log ? `Última alteração: ${log.porNome}, ${formatDateTimeBR(log.em)} — ${log.resumo}` : "Nenhuma alteração registrada."}
        </p>
        {!ehGeral(regra) && (
          <button type="button" onClick={remover} disabled={ocupado} className="inline-flex items-center gap-1 font-semibold hover:text-status-danger">
            <Trash2 size={13} /> Remover exceção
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
