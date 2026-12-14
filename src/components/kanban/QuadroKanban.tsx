"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CartaoAlertaLote, type PropsDoAlerta } from "@/components/kanban/CartaoAlertaLote";
import { CartaoPasta } from "@/components/kanban/CartaoPasta";
import type { ComponentProps } from "react";
import { Rotulo } from "@/components/admin/ui";
import { AvisoParametros } from "@/components/ui/AvisoParametros";
import { ETAPAS_26 } from "@/lib/etapas/catalogo";
import type { DadosKanban } from "@/lib/hooks/useKanban";
import { useParametros } from "@/lib/hooks/useParametros";
import { datasDosFeriados } from "@/lib/kanban/feriados";
import { separarPorVolume, type AlertaDeLote } from "@/lib/kanban/loteVolume";
import { alertasDaPasta, distribuir } from "@/lib/kanban/pastas";
import { ABAS, atraso, avancoRecente, pertenceA, situacaoDoCard, type Aba } from "@/lib/kanban/situacao";
import { cn } from "@/lib/utils/cn";
import { normalize } from "@/lib/utils/texto";

const SEM_RESPONSAVEL = "Sem responsável";
const SEM_PRODUTO = "Não informado";

const emOrdem = (valores: string[]) => [...new Set(valores)].sort((a, b) => a.localeCompare(b, "pt-BR"));

function Filtro({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: { valor: string; nome: string }[] }) {
  return (
    <label className="block min-w-0">
      <Rotulo>{rotulo}</Rotulo>
      <select className="input-field" value={valor} onChange={(e) => onChange(e.target.value)}>
        <option value="">{rotulo === "Praça" || rotulo === "Etapa" ? "Todas" : "Todos"}</option>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

interface Props {
  dados: DadosKanban;
  onBaixar: (id: string, documento: string, marcado: boolean) => Promise<string | null>;
  onGerarIA: ComponentProps<typeof CartaoPasta>["onGerarIA"];
  onCopiar: ComponentProps<typeof CartaoPasta>["onCopiar"];
  onEnviar: ComponentProps<typeof CartaoPasta>["onEnviar"];
  onCarregarEnvios: ComponentProps<typeof CartaoPasta>["onCarregarEnvios"];
  onAdicionarNota: ComponentProps<typeof CartaoPasta>["onAdicionarNota"];
  onAguardar: ComponentProps<typeof CartaoPasta>["onAguardar"];
  onRetomar: ComponentProps<typeof CartaoPasta>["onRetomar"];
  onConcluir: ComponentProps<typeof CartaoPasta>["onConcluir"];
  onReabrir: ComponentProps<typeof CartaoPasta>["onReabrir"];
  onAdicionarItem: ComponentProps<typeof CartaoPasta>["onAdicionarItem"];
  onRemoverItem: ComponentProps<typeof CartaoPasta>["onRemoverItem"];
  lote: Pick<PropsDoAlerta, "onGerar" | "onCopiar" | "onAguardar" | "onRetomar">;
}

/** Filtros e um bloco por etapa que tenha pasta, na ordem das etapas. */
export function QuadroKanban({ dados, onBaixar, onGerarIA, onCopiar, onEnviar, onCarregarEnvios, onAdicionarNota, onAguardar, onRetomar, onConcluir, onReabrir, onAdicionarItem, onRemoverItem, lote }: Props) {
  const { parametros, carregando, erro } = useParametros();
  const [colaborador, setColaborador] = useState("");
  const [praca, setPraca] = useState("");
  const [produto, setProduto] = useState("");
  const [codigoEtapa, setCodigoEtapa] = useState("");
  const [busca, setBusca] = useState("");
  const [recolhidos, setRecolhidos] = useState<string[]>([]);
  const [aba, setAba] = useState<Aba>("pendentes");

  // Cada card conta os dias úteis com o calendário da praça dele.
  const { individuais, alertas, silenciosas } = separarPorVolume(dados.pastas, dados.regras, dados.empreendimentos, dados.estadosLote, new Date(), dados.feriados);
  // Uma pasta pode ter card avulso e estar no resumo: as contagens são por pasta.
  const unicas = (avulsos: { pasta: { id: string } }[], lotes: { pastas: { id: string }[] }[]) =>
    new Set([...avulsos.map((c) => c.pasta.id), ...lotes.flatMap((a) => a.pastas.map((p) => p.id))]).size;
  // Quem avançou há pouco e ainda não tem card aparece só em "Concluídos" e "Todos".
  const comCard = new Set(individuais.map((p) => p.id));
  const soAvancadas = dados.pastas.filter((p) => !comCard.has(p.id) && avancoRecente(p));
  const cards = [...individuais, ...soAvancadas].map((pasta) => {
    const destino = distribuir(pasta, dados.regras, dados.empreendimentos);
    return { pasta, ...destino, feriados: datasDosFeriados(dados.feriados, destino.praca) };
  });
  const doLote = alertas.flatMap((a) => a.pastas);
  const nomes = emOrdem([...cards, ...alertas].map((c) => c.responsavel || SEM_RESPONSAVEL));
  const pracas = emOrdem([...cards, ...doLote].map((c) => c.praca).filter(Boolean));
  const produtos = emOrdem([...cards.map((c) => c.pasta), ...doLote].map((p) => p.empreendimento || SEM_PRODUTO));
  const etapasPresentes = ETAPAS_26.filter((e) => cards.some((c) => c.pasta.etapa === e.codigo) || alertas.some((a) => a.codigo === e.codigo));
  const termo = normalize(busca);
  const achou = (p: (typeof individuais)[number]) => !termo || normalize([p.cliente, p.empreendimento, p.unidade, p.numero, p.corretor].join(" ")).includes(termo);
  // O card de lote aparece quando alguma pasta dele bate com o filtro; a lista dele continua inteira.
  const alertasVisiveis = alertas.filter(
    (a) =>
      (!colaborador || (a.responsavel || SEM_RESPONSAVEL) === colaborador) &&
      (!codigoEtapa || a.codigo === codigoEtapa) &&
      a.pastas.some((p) => (!praca || p.praca === praca) && (!produto || (p.empreendimento || SEM_PRODUTO) === produto) && achou(p))
  );
  const visiveis = cards.filter(
    (c) =>
      (!colaborador || (c.responsavel || SEM_RESPONSAVEL) === colaborador) &&
      (!praca || c.praca === praca) &&
      (!produto || (c.pasta.empreendimento || SEM_PRODUTO) === produto) &&
      (!codigoEtapa || c.pasta.etapa === codigoEtapa) &&
      achou(c.pasta)
  );
  // Atrasadas e com alerta primeiro; depois as que estão há mais tempo na etapa.
  const peso = (c: (typeof cards)[number]) => alertasDaPasta(c.pasta, parametros, new Date(), c.feriados, c.regra).length;
  const naAba = (qual: Aba) => ({
    // "Só avançou" não é pendente: a etapa nova ainda não pede card.
    lista: visiveis.filter((c) =>
      comCard.has(c.pasta.id) ? pertenceA(qual, situacaoDoCard(c.pasta, c.regra, new Date(), c.feriados), !!avancoRecente(c.pasta)) : qual === "concluidos" || qual === "todos"
    ),
    lotes: alertasVisiveis.filter((a) => {
      if (qual === "atrasados") {
        const feriados = datasDosFeriados(dados.feriados, a.praca);
        return !a.aguardando && a.pastas.some((p) => atraso(p, a.regra, new Date(), feriados));
      }
      return qual === "todos" || (qual === "pendentes" && !a.aguardando) || (qual === "aguardando" && a.aguardando);
    }),
  });
  const contagens = Object.fromEntries(ABAS.map(({ id }) => [id, unicas(naAba(id).lista, naAba(id).lotes)])) as Record<Aba, number>;
  const daAba = naAba(aba);
  const ordenar = (a: (typeof cards)[number], b: (typeof cards)[number]) => {
    if (aba === "aguardando") return a.pasta.aguardandoPrazoEm!.localeCompare(b.pasta.aguardandoPrazoEm!);
    const feitaEm = (c: (typeof cards)[number]) => c.pasta.conclusao?.em ?? avancoRecente(c.pasta)?.em ?? "";
    if (aba === "concluidos") return feitaEm(b).localeCompare(feitaEm(a));
    return peso(b) - peso(a) || a.pasta.etapaDesde.localeCompare(b.pasta.etapaDesde);
  };
  const blocos = ETAPAS_26.map((etapa) => ({
    etapa,
    lista: daAba.lista.filter((c) => c.pasta.etapa === etapa.codigo).sort(ordenar),
    lotes: daAba.lotes.filter((a) => a.codigo === etapa.codigo),
  })).filter((c) => c.lista.length > 0 || c.lotes.length > 0);

  const cartaoDoLote = (a: AlertaDeLote) => (
    <CartaoAlertaLote key={`${a.id}:${a.hash}`} alerta={a} feriados={datasDosFeriados(dados.feriados, a.praca)} iaDisponivel={dados.iaDisponivel} {...lote} />
  );

  const cartao = (c: (typeof cards)[number]) => (
    <CartaoPasta
      key={`${c.pasta.id}:${c.pasta.atualizadoEm}`}
      {...c}
      parametros={parametros}
      parametrosProntos={!carregando && !erro}
      iaDisponivel={dados.iaDisponivel}
      onBaixar={async (id, documento, marcado) => {
        const falha = await onBaixar(id, documento, marcado);
        if (!falha) {
          const antes = c.pasta.checklist?.documentos ?? [];
          const depois = marcado ? [...antes, documento] : antes.filter((x) => x !== documento);
          c.pasta.checklist = { ...c.pasta.checklist, documentos: depois };
        }
        return falha;
      }}
      onGerarIA={async (id, modo, falou, checklist, forcar) => {
        const texto = await onGerarIA(id, modo, falou, checklist, forcar);
        // Mantém o que a IA gravou se o card for remontado pelo filtro.
        if (texto.meta) {
          c.pasta.mensagemSugeridaIA = texto.mensagem;
          c.pasta.orientacaoIA = texto.orientacao;
          c.pasta.iaMeta = texto.meta;
          c.pasta.documentosEspecificos = texto.itens;
          delete c.pasta.iaPendente;
        }
        return texto;
      }}
      onCopiar={onCopiar}
      onEnviar={onEnviar}
      onCarregarEnvios={onCarregarEnvios}
      onAdicionarNota={onAdicionarNota}
      onAguardar={onAguardar}
      onRetomar={onRetomar}
      onConcluir={onConcluir}
      onReabrir={onReabrir}
      resumido={aba === "aguardando" || aba === "concluidos"}
      onAdicionarItem={onAdicionarItem}
      onRemoverItem={onRemoverItem}
    />
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="surface-card flex flex-col gap-3 p-3 sm:p-4">
        <div role="group" aria-label="Filtrar por colaborador" className="flex flex-wrap gap-2">
          {["", ...nomes].map((n) => (
            <button key={n} type="button" aria-pressed={colaborador === n} onClick={() => setColaborador(n)} className={cn("pill", colaborador === n ? "pill-ativa" : "pill-inativa")}>
              {n || "Todos"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Filtro rotulo="Praça" valor={praca} onChange={setPraca} opcoes={pracas.map((p) => ({ valor: p, nome: p }))} />
          <Filtro rotulo="Produto" valor={produto} onChange={setProduto} opcoes={produtos.map((p) => ({ valor: p, nome: p }))} />
          <Filtro rotulo="Etapa" valor={codigoEtapa} onChange={setCodigoEtapa} opcoes={etapasPresentes.map((e) => ({ valor: e.codigo, nome: `${e.codigo} · ${e.nome}` }))} />
          <label className="block min-w-0">
            <Rotulo>Busca rápida</Rotulo>
            <input className="input-field" placeholder="Cliente, nº, unidade, corretor…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-ink-muted">
          {unicas(visiveis, alertasVisiveis)} de {unicas(cards, alertas)} pastas com esses filtros.
          {silenciosas > 0 && ` Mais ${silenciosas} sem card por enquanto, à espera do gatilho da etapa.`}
        </p>
        <AvisoParametros carregando={carregando} erro={erro} />
      </div>

      <div role="group" aria-label="Situação das pastas" className="flex flex-wrap gap-2">
        {ABAS.map(({ id, nome }) => {
          const critico = id === "atrasados" && contagens[id] > 0;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={aba === id}
              onClick={() => setAba(id)}
              className={cn("pill", aba === id ? "pill-ativa" : "pill-inativa", critico && (aba === id ? "border-status-danger bg-status-danger hover:bg-status-danger" : "border-status-danger text-status-danger dark:text-status-danger"))}
            >
              {nome} ({contagens[id]})
            </button>
          );
        })}
      </div>

      {blocos.length === 0 && (
        <p className="p-6 text-center text-sm text-ink-muted">
          {cards.length || doLote.length ? "Nenhuma pasta nesta aba com esses filtros." : "Nenhuma pasta ainda. Elas aparecem aqui depois que a planilha é importada em “Importar Planilha”."}
        </p>
      )}
      {blocos.map(({ etapa, lista, lotes }) => {
        const pastasNoBloco = unicas(lista, lotes);
        const aberto = !recolhidos.includes(etapa.codigo);
        return (
          <section key={etapa.codigo} aria-label={`Etapa ${etapa.codigo}`} className="flex min-w-0 flex-col gap-3">
            <h2>
              <button
                type="button"
                aria-expanded={aberto}
                onClick={() => setRecolhidos((atual) => (aberto ? [...atual, etapa.codigo] : atual.filter((c) => c !== etapa.codigo)))}
                className="flex w-full items-center gap-3 rounded-[8px] bg-morar-primary px-4 py-2 text-left text-sm font-semibold text-white transition-colors hover:bg-morar-hover"
              >
                <span className="min-w-0 flex-1 break-words">
                  {etapa.codigo} - {etapa.nome}
                </span>
                <span className="shrink-0 rounded-full bg-white/20 px-2 text-xs tabular-nums">
                  {pastasNoBloco} {pastasNoBloco === 1 ? "pasta" : "pastas"}
                </span>
                <ChevronDown size={16} className={cn("shrink-0 transition-transform", aberto && "rotate-180")} />
              </button>
            </h2>
            {/* Recolhido só esconde: o que foi marcado no card continua. Filtrado é desmontado. */}
            <div className={cn("grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3", !aberto && "hidden")}>
              {lotes.map(cartaoDoLote)}
              {lista.map(cartao)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
