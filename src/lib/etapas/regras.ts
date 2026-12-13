// Regra de uma etapa: quem faz, o que faz e o que falar. Cada etapa tem um ou mais cards: o principal
// (documento com o próprio código) e os criados pelo gestor ("codigo__…"), cada um valendo para uma
// combinação de praça e produto. Módulo puro: usado pela tela, pela API e pelo roteador.
import { CARGOS_REGRA, DESTINOS_ESPECIAIS, ETAPAS_26, etapaDoCatalogo, nomeDoCargoRegra, rotuloDaEtapa, type CargoRegra } from "./catalogo";
import { mensagensSugeridas, modosDaEtapa, type Mensagens } from "./mensagens";
import { normalize } from "@/lib/utils/texto";

export const COLECAO_REGRAS = "configuracoes_etapas";
export const LIMITE_TEXTO = 4000;
/** Marca de regra gravada automaticamente na importação; some quando o gestor salva o card. */
export const ORIGEM_SUGERIDA = "sugerida_ia";
export const MENSAGEM_CONFLITO =
  "Esta etapa foi alterada por outro gestor enquanto você editava. Atualize a página para ver a versão mais recente antes de salvar.";

export interface DadosRegra {
  codigo: string;
  /** "" = todas as praças. */
  praca: string;
  /** "" = todos os produtos. */
  produto: string;
  cargo: CargoRegra;
  /** "" = sem pessoa fixa: vai para a fila do cargo. */
  colaboradorId: string;
  colaboradorNome: string;
  /** Código da etapa; "" = encerramento. */
  proximaEtapa: string;
  seNaoContinuar: string;
  /** Regra do Gestor: o que o colaborador faz. */
  acao: string;
  /** O que a IA sugeriu a partir da regra do gestor. Ausente nas regras anteriores ao campo. */
  sugestaoIA?: string;
  mensagens: Mensagens;
}

export interface Alteracao {
  porNome: string;
  em: string;
  resumo: string;
}

export interface Regra extends DadosRegra {
  id: string;
  /** null = sugestão padrão, ainda não salva. */
  ultimaAlteracao: Alteracao | null;
  origem?: typeof ORIGEM_SUGERIDA;
}

/** "Morada de Vitória" e "MORADA  VITÓRIA" são o mesmo nome. */
export const chaveNome = (texto: string) =>
  normalize(texto)
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !["de", "da", "do", "das", "dos"].includes(p))
    .join(" ");

/** O card principal ou um dos criados para essa etapa. */
export const ehCardDaEtapa = (id: string, codigo: string) => id === codigo || (id.startsWith(`${codigo}__`) && /^[a-z0-9._-]+$/.test(id));

export const idDeNovoCard = (codigo: string) => `${codigo}__${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const ehGeral = (r: Pick<DadosRegra, "praca" | "produto">) => !chaveNome(r.praca) && !chaveNome(r.produto);

/** O card desta etapa (que não seja o próprio) que já vale para a mesma praça e produto. */
export const cardNoMesmoEscopo = (cards: Regra[], dados: Pick<DadosRegra, "codigo" | "praca" | "produto">, id: string) =>
  cards.find((r) => r.codigo === dados.codigo && r.id !== id && chaveNome(r.praca) === chaveNome(dados.praca) && chaveNome(r.produto) === chaveNome(dados.produto));

export const mensagemDuplicado = (d: Pick<DadosRegra, "codigo" | "praca" | "produto">) =>
  `Já existe um card da etapa ${d.codigo} para ${d.praca || "todas as praças"} · ${d.produto || "todos os produtos"}. Escolha outra Praça ou Produto para salvar.`;

/** A etiqueta que diferencia os cards da mesma etapa. */
export const rotuloDoCard = (r: Pick<DadosRegra, "praca" | "produto" | "colaboradorNome">) =>
  ehGeral(r) ? "Regra Geral" : [r.praca, r.produto, r.colaboradorNome.trim().split(" ")[0]].filter(Boolean).join(" · ");

/** Card novo: herda os textos do principal; praça, produto e pessoa ficam para o gestor escolher. */
export function novoCard({ origem: _, ...principal }: Regra): Regra {
  return {
    ...principal,
    id: idDeNovoCard(principal.codigo),
    praca: "",
    produto: "",
    colaboradorId: "",
    colaboradorNome: "",
    mensagens: { ...principal.mensagens },
    ultimaAlteracao: null,
  };
}

export function regraPadrao(codigo: string): Regra {
  const etapa = etapaDoCatalogo(codigo)!;
  return {
    id: codigo,
    codigo,
    praca: "",
    produto: "",
    cargo: etapa.cargo,
    colaboradorId: "",
    colaboradorNome: "",
    proximaEtapa: etapa.destinos[0] ?? "",
    seNaoContinuar: etapa.seNaoContinuar,
    acao: [etapa.acao, etapa.passos.map((p, i) => `${i + 1}. ${p}`).join("\n")].filter(Boolean).join("\n\n"),
    mensagens: mensagensSugeridas(codigo),
    ultimaAlteracao: null,
  };
}

/**
 * "Restaurar padrão": o último salvo (ou, se nunca houve, o texto do catálogo que veio em `salvo`)
 * volta para a regra, as mensagens e a sugestão. Os seletores ficam como estão na tela.
 */
export const restaurarSalvo = (rascunho: DadosRegra, salvo: DadosRegra): DadosRegra => ({
  ...rascunho,
  acao: salvo.acao,
  mensagens: { ...salvo.mensagens },
  sugestaoIA: salvo.sugestaoIA,
});

/** O que a tela lista: em cada etapa, o card principal (salvo ou sugerido) e os demais. */
export function montarPainel(salvas: Regra[]): Regra[] {
  return ETAPAS_26.flatMap(({ codigo }) => {
    const daEtapa = salvas.filter((r) => r.codigo === codigo);
    const demais = daEtapa.filter((r) => r.id !== codigo).sort((a, b) => a.id.localeCompare(b.id));
    return [daEtapa.find((r) => r.id === codigo) ?? regraPadrao(codigo), ...demais];
  });
}

const destinoValido = (x: string) => !!etapaDoCatalogo(x) || DESTINOS_ESPECIAIS.includes(x);

/** Valida o que chegou do navegador; devolve os dados limpos ou a mensagem de erro. */
export function lerDadosRegra(bruto: unknown): DadosRegra | string {
  const d = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const codigo = texto(d.codigo, 10);
  if (!etapaDoCatalogo(codigo)) return "Etapa inválida.";
  const cargo = CARGOS_REGRA.find((c) => c.id === d.cargo)?.id;
  if (!cargo) return "Escolha o cargo.";
  const destino = (v: unknown) => texto(v, 20);
  const proximaEtapa = destino(d.proximaEtapa);
  const seNaoContinuar = destino(d.seNaoContinuar);
  if ([proximaEtapa, seNaoContinuar].some((x) => x && !destinoValido(x))) return "Etapa de destino inválida.";
  const recebidas = (d.mensagens && typeof d.mensagens === "object" ? d.mensagens : {}) as Record<string, unknown>;
  const mensagens = Object.fromEntries(modosDaEtapa(codigo).map((m) => [m.id, texto(recebidas[m.id], LIMITE_TEXTO)]));
  return {
    codigo,
    praca: texto(d.praca, 60),
    produto: texto(d.produto, 80),
    cargo,
    colaboradorId: texto(d.colaboradorId, 128),
    colaboradorNome: "",
    proximaEtapa,
    seNaoContinuar,
    acao: texto(d.acao, LIMITE_TEXTO),
    sugestaoIA: texto(d.sugestaoIA, LIMITE_TEXTO),
    mensagens,
  };
}

const destinoLegivel = (codigo: string) => (!codigo ? "Encerramento" : etapaDoCatalogo(codigo) ? rotuloDaEtapa(codigo) : codigo);

/** "o que mudou", para o log. */
export function resumirMudancas(antes: DadosRegra, depois: DadosRegra): string {
  const itens: string[] = [];
  const troca = (rotulo: string, a: string, b: string) => a !== b && itens.push(`${rotulo}: ${a} → ${b}`);
  troca("Cargo", nomeDoCargoRegra(antes.cargo), nomeDoCargoRegra(depois.cargo));
  troca("Colaborador", antes.colaboradorNome || "fila do cargo", depois.colaboradorNome || "fila do cargo");
  troca("Praça", antes.praca || "Todas", depois.praca || "Todas");
  troca("Produto", antes.produto || "Todos", depois.produto || "Todos");
  troca("Próxima etapa", destinoLegivel(antes.proximaEtapa), destinoLegivel(depois.proximaEtapa));
  troca("Se não continuar", destinoLegivel(antes.seNaoContinuar), destinoLegivel(depois.seNaoContinuar));
  if (antes.acao.trim() !== depois.acao.trim()) itens.push("Texto do que o colaborador faz");
  if ((antes.sugestaoIA ?? "").trim() !== (depois.sugestaoIA ?? "").trim()) itens.push("Sugestão da IA");
  for (const m of modosDaEtapa(depois.codigo)) {
    if ((antes.mensagens[m.id] ?? "").trim() !== (depois.mensagens[m.id] ?? "").trim()) {
      itens.push(m.id === "padrao" ? "Mensagem ao corretor" : `Mensagem “${m.nome}”`);
    }
  }
  return itens.join("; ") || "Salvo sem mudanças";
}
