// Regra de uma etapa: quem faz, o que faz e o que falar. Cada etapa tem a regra geral (qualquer praça
// e produto) e pode ter exceções por praça e/ou produto. Módulo puro: usado pela tela, pela API e
// pelo roteador.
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
  acao: string;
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

/** A geral usa o próprio código; a exceção acrescenta o escopo, então dois escopos nunca colidem. */
export function idDaRegra(codigo: string, praca: string, produto: string): string {
  const p = chaveNome(praca);
  const e = chaveNome(produto);
  return p || e ? `${codigo}__${p.replace(/ /g, "-")}__${e.replace(/ /g, "-")}` : codigo;
}

export const ehGeral = (r: Pick<DadosRegra, "praca" | "produto">) => !chaveNome(r.praca) && !chaveNome(r.produto);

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

/** O que a tela lista: as 26 gerais (salvas ou sugeridas) e as exceções, na ordem das etapas. */
export function montarPainel(salvas: Regra[]): Regra[] {
  return ETAPAS_26.flatMap(({ codigo }) => {
    const daEtapa = salvas.filter((r) => r.codigo === codigo);
    const excecoes = daEtapa.filter((r) => !ehGeral(r)).sort((a, b) => a.id.localeCompare(b.id));
    return [daEtapa.find(ehGeral) ?? regraPadrao(codigo), ...excecoes];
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
  for (const m of modosDaEtapa(depois.codigo)) {
    if ((antes.mensagens[m.id] ?? "").trim() !== (depois.mensagens[m.id] ?? "").trim()) {
      itens.push(m.id === "padrao" ? "Mensagem ao corretor" : `Mensagem “${m.nome}”`);
    }
  }
  return itens.join("; ") || "Salvo sem mudanças";
}
