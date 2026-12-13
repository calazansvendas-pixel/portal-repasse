"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CartaoPasta } from "@/components/kanban/CartaoPasta";
import type { ComponentProps } from "react";
import { Rotulo } from "@/components/admin/ui";
import { AvisoParametros } from "@/components/ui/AvisoParametros";
import { ETAPAS_26 } from "@/lib/etapas/catalogo";
import type { DadosKanban } from "@/lib/hooks/useKanban";
import { useParametros } from "@/lib/hooks/useParametros";
import { emEspera } from "@/lib/kanban/espera";
import { datasDosFeriados } from "@/lib/kanban/feriados";
import { alertasDaPasta, chaveChecklist, distribuir } from "@/lib/kanban/pastas";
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
  onMarcar: (id: string, etapa: string, marcados: string[]) => Promise<string | null>;
  onBaixar: (id: string, documento: string, marcado: boolean) => Promise<string | null>;
  onGerarIA: ComponentProps<typeof CartaoPasta>["onGerarIA"];
  onCopiar: ComponentProps<typeof CartaoPasta>["onCopiar"];
  onAdicionarNota: ComponentProps<typeof CartaoPasta>["onAdicionarNota"];
  onAguardar: ComponentProps<typeof CartaoPasta>["onAguardar"];
  onRetomar: ComponentProps<typeof CartaoPasta>["onRetomar"];
  onAdicionarItem: ComponentProps<typeof CartaoPasta>["onAdicionarItem"];
  onRemoverItem: ComponentProps<typeof CartaoPasta>["onRemoverItem"];
}

/** Filtros e um bloco por etapa que tenha pasta, na ordem das etapas. */
export function QuadroKanban({ dados, onMarcar, onBaixar, onGerarIA, onCopiar, onAdicionarNota, onAguardar, onRetomar, onAdicionarItem, onRemoverItem }: Props) {
  const { parametros, carregando, erro } = useParametros();
  const [colaborador, setColaborador] = useState("");
  const [praca, setPraca] = useState("");
  const [produto, setProduto] = useState("");
  const [codigoEtapa, setCodigoEtapa] = useState("");
  const [busca, setBusca] = useState("");
  const [recolhidos, setRecolhidos] = useState<string[]>([]);
  const [verAguardando, setVerAguardando] = useState(false);

  // Cada card conta os dias úteis com o calendário da praça dele.
  const cards = dados.pastas.map((pasta) => {
    const destino = distribuir(pasta, dados.regras, dados.empreendimentos);
    return { pasta, ...destino, feriados: datasDosFeriados(dados.feriados, destino.praca) };
  });
  const nomes = emOrdem(cards.map((c) => c.responsavel || SEM_RESPONSAVEL));
  const pracas = emOrdem(cards.map((c) => c.praca).filter(Boolean));
  const produtos = emOrdem(cards.map((c) => c.pasta.empreendimento || SEM_PRODUTO));
  const etapasPresentes = ETAPAS_26.filter((e) => cards.some((c) => c.pasta.etapa === e.codigo));
  const termo = normalize(busca);
  const visiveis = cards.filter(
    (c) =>
      (!colaborador || (c.responsavel || SEM_RESPONSAVEL) === colaborador) &&
      (!praca || c.praca === praca) &&
      (!produto || (c.pasta.empreendimento || SEM_PRODUTO) === produto) &&
      (!codigoEtapa || c.pasta.etapa === codigoEtapa) &&
      (!termo || normalize([c.pasta.cliente, c.pasta.empreendimento, c.pasta.unidade, c.pasta.numero, c.pasta.corretor].join(" ")).includes(termo))
  );
  // Atrasadas e com alerta primeiro; depois as que estão há mais tempo na etapa.
  const peso = (c: (typeof cards)[number]) => alertasDaPasta(c.pasta, parametros, new Date(), c.feriados).length;
  const ativas = visiveis.filter((c) => !emEspera(c.pasta));
  const aguardando = visiveis.filter((c) => emEspera(c.pasta)).sort((a, b) => a.pasta.aguardandoPrazoEm!.localeCompare(b.pasta.aguardandoPrazoEm!));
  const blocos = ETAPAS_26.map((etapa) => ({
    etapa,
    lista: ativas.filter((c) => c.pasta.etapa === etapa.codigo).sort((a, b) => peso(b) - peso(a) || a.pasta.etapaDesde.localeCompare(b.pasta.etapaDesde)),
  })).filter((c) => c.lista.length > 0);

  const cartao = (c: (typeof cards)[number]) => (
    <CartaoPasta
      key={`${c.pasta.id}:${c.pasta.atualizadoEm}`}
      {...c}
      parametros={parametros}
      parametrosProntos={!carregando && !erro}
      iaDisponivel={dados.iaDisponivel}
      onMarcar={async (id, codigo, marcados) => {
        const falha = await onMarcar(id, codigo, marcados);
        // Mantém a marcação se o card for remontado pelo filtro.
        if (!falha) c.pasta.checklist = { ...c.pasta.checklist, [chaveChecklist(codigo)]: marcados };
        return falha;
      }}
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
      onAdicionarNota={onAdicionarNota}
      onAguardar={onAguardar}
      onRetomar={onRetomar}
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
          {visiveis.length} de {cards.length} pastas: {ativas.length} na fila ativa, {aguardando.length} aguardando.
        </p>
        <AvisoParametros carregando={carregando} erro={erro} />
      </div>

      {aguardando.length > 0 && (
        <section aria-label="Aguardando Retorno" className="flex min-w-0 flex-col gap-3">
          <h2>
            <button
              type="button"
              aria-expanded={verAguardando}
              onClick={() => setVerAguardando((v) => !v)}
              className="surface-card flex w-full items-center gap-3 px-4 py-2 text-left text-sm font-semibold text-morar-primary transition-colors hover:bg-morar-soft dark:text-brand-300 dark:hover:bg-white/5"
            >
              <span className="min-w-0 flex-1">Aguardando Retorno</span>
              <span className="shrink-0 rounded-full bg-morar-tint px-2 text-xs tabular-nums dark:bg-white/10">
                {aguardando.length} {aguardando.length === 1 ? "pasta" : "pastas"}
              </span>
              <ChevronDown size={16} className={cn("shrink-0 transition-transform", verAguardando && "rotate-180")} />
            </button>
          </h2>
          <div className={cn("grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3", !verAguardando && "hidden")}>{aguardando.map(cartao)}</div>
        </section>
      )}

      {blocos.length === 0 && (
        <p className="p-6 text-center text-sm text-ink-muted">
          {aguardando.length ? "Nada na fila ativa: as pastas deste filtro estão aguardando retorno." : cards.length ? "Nenhuma pasta com esse filtro." : "Nenhuma pasta ainda. Elas aparecem aqui depois que a planilha é importada em “Importar Planilha”."}
        </p>
      )}
      {blocos.map(({ etapa, lista }) => {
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
                  {lista.length} {lista.length === 1 ? "pasta" : "pastas"}
                </span>
                <ChevronDown size={16} className={cn("shrink-0 transition-transform", aberto && "rotate-180")} />
              </button>
            </h2>
            {/* Recolhido só esconde: o que foi marcado no card continua. Filtrado é desmontado. */}
            <div className={cn("grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3", !aberto && "hidden")}>
              {lista.map(cartao)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
