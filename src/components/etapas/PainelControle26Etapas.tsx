"use client";

import { useState } from "react";
import { FileText, Plus, Search } from "lucide-react";
import { Botao, Rotulo } from "@/components/admin/ui";
import { CartaoRegraEtapa } from "@/components/etapas/CartaoRegraEtapa";
import { ModalPlaybookEtapas } from "@/components/etapas/ModalPlaybookEtapas";
import { ETAPAS_26, etapaDoCatalogo, rotuloDaEtapa } from "@/lib/etapas/catalogo";
import { montarPlaybook, type Playbook } from "@/lib/etapas/playbook";
import { chaveNome, montarPainel, novoCard, slaDaRegra, type DadosRegra, type Regra } from "@/lib/etapas/regras";
import { useEmpreendimentos } from "@/lib/hooks/useEmpreendimentos";
import { useRegrasEtapas } from "@/lib/hooks/useRegrasEtapas";
import { normalize } from "@/lib/utils/texto";
import { cn } from "@/lib/utils/cn";
import { formatDateTimeBR } from "@/lib/utils/dates";
import { avisar } from "@/lib/store/avisos";

const FILTROS_DE_CARGO = [
  { id: "", nome: "Todos os Cargos" },
  { id: "assistente", nome: "Assistente" },
  { id: "analista", nome: "Analista" },
  { id: "coordenador", nome: "Coordenador (Modo Cópia / SLA)" },
  { id: "gerencia", nome: "Gerente" },
];

const SEM_FILTRO = { cargo: "", colaborador: "", praca: "", produto: "", etapa: "", busca: "" };

function passa(r: Regra, f: typeof SEM_FILTRO): boolean {
  const etapa = etapaDoCatalogo(r.codigo)!;
  // O Coordenador recebe em cópia tudo que estoura prazo, além do que é dele.
  if (f.cargo === "coordenador" ? r.cargo !== "coordenador" && !slaDaRegra(r) : f.cargo && r.cargo !== f.cargo) return false;
  if (f.colaborador && r.colaboradorId !== f.colaborador) return false;
  // Praça e produto mostram o que vale para a escolha: as regras dela e as gerais.
  if (f.praca && r.praca && chaveNome(r.praca) !== chaveNome(f.praca)) return false;
  if (f.produto && r.produto && chaveNome(r.produto) !== chaveNome(f.produto)) return false;
  if (f.etapa && r.codigo !== f.etapa) return false;
  const termo = normalize(f.busca);
  return !termo || normalize([r.codigo, etapa.nome, r.acao, ...Object.values(r.mensagens)].join(" ")).includes(termo);
}

export function PainelControle26Etapas() {
  const { regras, colaboradores, pracas, carregando, erro, recarregar, salvar, remover } = useRegrasEtapas();
  const { ativos: produtos } = useEmpreendimentos();
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const mudar = (campos: Partial<typeof SEM_FILTRO>) => setFiltro((f) => ({ ...f, ...campos }));
  // Cards criados e ainda não salvos só existem na tela.
  const [novos, setNovos] = useState<Regra[]>([]);
  const [etapaDoNovo, setEtapaDoNovo] = useState("");
  // Todos os cards nascem recolhidos.
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) =>
    setAbertos((atual) => {
      const proximo = new Set(atual);
      if (!proximo.delete(id)) proximo.add(id);
      return proximo;
    });
  const [playbook, setPlaybook] = useState<Playbook | null>(null);
  const [gerando, setGerando] = useState(false);
  const gravados = montarPainel(regras);
  const cards = montarPainel([...regras, ...novos.filter((n) => !regras.some((r) => r.id === n.id))]);
  // Card ainda não salvo nunca é escondido pelo filtro.
  const visiveis = new Set(cards.filter((r) => novos.some((n) => n.id === r.id) || passa(r, filtro)).map((r) => r.id));
  const descartar = (id: string) => setNovos((lista) => lista.filter((n) => n.id !== id));

  function criarCard(codigo: string) {
    const principal = gravados.find((r) => r.id === codigo)!;
    const novo = novoCard(principal);
    setNovos((lista) => [...lista, novo]);
    // Quem acabou de criar vai preencher: já nasce aberto.
    alternar(novo.id);
  }

  /** Relê o que está salvo agora: outra pessoa pode ter mudado desde que a tela abriu. */
  async function gerarPlaybook() {
    setGerando(true);
    const atuais = await recarregar();
    setGerando(false);
    if (!atuais) return avisar("Não foi possível ler as regras agora. Tente novamente.");
    setPlaybook(montarPlaybook(montarPainel(atuais), colaboradores.map((c) => c.nome), formatDateTimeBR(new Date().toISOString())));
  }

  async function salvarCard(dados: DadosRegra, id: string, versaoEsperada: string | null) {
    const resultado = await salvar(dados, id, versaoEsperada);
    if (!("erro" in resultado)) descartar(id);
    return resultado;
  }

  async function removerCard(id: string) {
    const falha = regras.some((r) => r.id === id) ? await remover(id) : null;
    if (!falha) descartar(id);
    return falha;
  }

  const seletor = (rotulo: string, valor: string, aoMudar: (v: string) => void, todos: string, opcoes: [string, string][], destacar = false) => (
    <label className="block min-w-0">
      <Rotulo>{rotulo}</Rotulo>
      <select className={cn("input-field", destacar && valor && "input-destaque")} value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{todos}</option>
        {opcoes.map(([id, nome]) => (
          <option key={id} value={id}>
            {nome}
          </option>
        ))}
      </select>
    </label>
  );

  if (carregando) return <p className="p-6 text-center text-sm text-ink-muted">Carregando as regras…</p>;
  // Sem ler o que está salvo, não mostra os cards: salvar por cima apagaria a regra real.
  if (erro) return <p className="rounded-md border border-status-danger/30 bg-status-danger/10 p-3 text-sm text-status-danger">{erro}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-end">
        <Botao tom="editar" className="sm:mr-auto" onClick={gerarPlaybook} disabled={gerando}>
          <FileText size={14} /> {gerando ? "Gerando…" : "Gerar Playbook da Equipe"}
        </Botao>
        <label className="block min-w-0 sm:w-[360px]">
          <Rotulo>Etapa do novo card</Rotulo>
          <select className="input-field" value={etapaDoNovo} onChange={(e) => setEtapaDoNovo(e.target.value)}>
            <option value="">Escolha a etapa…</option>
            {ETAPAS_26.map((e) => (
              <option key={e.codigo} value={e.codigo}>
                {rotuloDaEtapa(e.codigo)}
              </option>
            ))}
          </select>
        </label>
        <Botao tom="verde" onClick={() => criarCard(etapaDoNovo)} disabled={!etapaDoNovo}>
          <Plus size={14} /> Criar novo card
        </Botao>
      </div>

      {playbook && <ModalPlaybookEtapas playbook={playbook} onClose={() => setPlaybook(null)} />}

      <div className="surface-card overflow-hidden">
        <div className="card-header flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-label">Filtros</h2>
          <div className="flex flex-wrap gap-2">
            <Botao tom="editar" className="px-3" onClick={() => setAbertos(new Set(cards.map((r) => r.id)))}>
              Expandir todos
            </Botao>
            <Botao tom="editar" className="px-3" onClick={() => setAbertos(new Set())}>
              Recolher todos
            </Botao>
          </div>
        </div>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
        <div role="group" aria-label="Filtrar por cargo" className="flex flex-wrap gap-2">
          {FILTROS_DE_CARGO.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filtro.cargo === c.id}
              onClick={() => mudar({ cargo: c.id })}
              className={cn("pill", filtro.cargo === c.id ? "pill-ativa" : "pill-inativa")}
            >
              {c.nome}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {seletor("Colaborador", filtro.colaborador, (v) => mudar({ colaborador: v }), "Todos", colaboradores.map((c) => [c.uid, c.nome]), true)}
          {seletor("Praça", filtro.praca, (v) => mudar({ praca: v }), "Todas", pracas.map((p) => [p, p]))}
          {seletor("Produto", filtro.produto, (v) => mudar({ produto: v }), "Todos", produtos.map((p) => [p, p]))}
          {seletor("Etapa", filtro.etapa, (v) => mudar({ etapa: v }), `Todas (${ETAPAS_26.length})`, ETAPAS_26.map((e) => [e.codigo, rotuloDaEtapa(e.codigo)]))}
        </div>
        <label className="relative block">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            aria-label="Buscar"
            className="input-field pl-9"
            placeholder="Buscar por código, nome da etapa, ação ou texto da fala…"
            value={filtro.busca}
            onChange={(e) => mudar({ busca: e.target.value })}
          />
        </label>
        </div>
        <p className="card-footer">
          Sem pessoa fixa no card, vale a distribuição oficial: Serra → Catharina; Vila Velha → Eliane; Vitória/Jardim Camburi → Catharina; Repasse/Banco → Andressa; 3.99 → Paulo (demais etapas de Analista também).{" "}
          {visiveis.size} de {cards.length} cards. Nas mensagens use {"{cliente}"}, {"{empreendimento}"}, {"{unidade}"}, {"{observacao}"} e {"{financiamento}"}.
        </p>
      </div>

      {visiveis.size === 0 && <p className="p-6 text-center text-sm text-ink-muted">Nenhuma regra com esse filtro.</p>}
      {cards.map((r) => (
        // Escondido em vez de desmontado: filtrar não descarta o que está sendo digitado.
        <div key={r.id} className={cn(!visiveis.has(r.id) && "hidden")}>
          <CartaoRegraEtapa
            regra={r}
            aberto={abertos.has(r.id)}
            onAlternar={() => alternar(r.id)}
            cards={gravados.filter((g) => g.codigo === r.codigo)}
            onNovoCard={criarCard}
            colaboradores={colaboradores}
            pracas={pracas}
            produtos={produtos}
            onSalvar={salvarCard}
            onRemover={removerCard}
            onRecarregar={recarregar}
          />
        </div>
      ))}
    </div>
  );
}
