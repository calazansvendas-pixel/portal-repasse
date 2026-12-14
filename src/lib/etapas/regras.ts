// Regra de uma etapa: quem faz, o que faz e o que falar. Cada etapa tem um ou mais cards: o principal
// (documento com o próprio código) e os criados pelo gestor ("codigo__…"), cada um valendo para uma
// combinação de praça e produto. Módulo puro: usado pela tela, pela API e pelo roteador.
import { CARGOS_REGRA, DESTINOS_ESPECIAIS, ETAPAS_26, etapaDoCatalogo, etapaNova, nomeDoCargoRegra, redefinirEtapas, registrarEtapas, rotuloDaEtapa, type CargoRegra } from "./catalogo";
import { mensagensSugeridas, modosDaEtapa, type Mensagens } from "./mensagens";
import { normalize } from "@/lib/utils/texto";

export const COLECAO_REGRAS = "configuracoes_etapas";
export const LIMITE_TEXTO = 4000;
/** Marca de regra gravada automaticamente na importação; some quando o gestor salva o card. */
export const ORIGEM_SUGERIDA = "sugerida_ia";
export const LIMITE_VOLUME_PADRAO = 5;
export const DIAS_ALERTA_PADRAO = 5;
export const MENSAGEM_CONFLITO =
  "Esta etapa foi alterada por outro gestor enquanto você editava. Atualize a página para ver a versão mais recente antes de salvar.";

// Distribuição oficial. Vale quando o card não tem pessoa fixa.

/** Etapas de Assistente: quem cuida depende da praça. */
export const ASSISTENTE_DA_PRACA: Record<string, string> = {
  Serra: "Catharina",
  "Vila Velha": "Eliane",
  Vitória: "Catharina",
  "Jardim Camburi": "Catharina",
};

/** Etapas com a mesma pessoa em qualquer praça. */
export const RESPONSAVEL_FIXO: Record<string, string> = {
  ...Object.fromEntries(
    ["0.04", "0.15", "2.04", "2.07", "2.08", "2.09", "5.03", "5.04", "5.05", "5.06", "5.07", "5.17", "9.01", "9.09"].map((c) => [c, "Andressa"])
  ),
  "3.99": "Paulo",
};

/** O cargo de quem tem pessoa fixa: substitui o do catálogo. */
const CARGO_DE: Record<string, CargoRegra> = { Andressa: "analista", Paulo: "coordenador" };
export const cargoDaEtapa = (codigo: string, doCatalogo: CargoRegra): CargoRegra => CARGO_DE[RESPONSAVEL_FIXO[codigo]] ?? doCatalogo;

/** As demais etapas de Analista. */
export const ANALISTA_PADRAO = "Paulo";

/** Quem a política indica sem olhar a praça. "" = depende da praça ou da fila do cargo. */
export const responsavelDaEtapa = (codigo: string, cargo: CargoRegra): string => RESPONSAVEL_FIXO[codigo] ?? (cargo === "analista" ? ANALISTA_PADRAO : "");

/** Quem cuida quando o card não fixa uma pessoa. "" = fila do cargo. */
export const responsavelPadrao = (cargo: CargoRegra, praca: string, codigo = ""): string =>
  responsavelDaEtapa(codigo, cargo) || (cargo === "assistente" ? ASSISTENTE_DA_PRACA[praca] ?? "" : "");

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
  /** SLA editado no card, em dias úteis. 0 = sem SLA; ausente = o do catálogo (ver `slaDaRegra`). */
  slaDiasUteis?: number;
  // Três gatilhos independentes. Ausentes = só o card na entrada, como sempre foi.
  /** false = a pasta entra sem card avulso; só os outros gatilhos a trazem. */
  cardNaEntrada?: boolean;
  alertarPorDias?: boolean;
  /** Dias úteis na etapa. O alerta se repete a cada múltiplo. */
  diasParaAlerta?: number;
  /** uid. "" = a mesma pessoa da etapa ou a fila do cargo. */
  responsavelAlertaDias?: string;
  responsavelAlertaDiasNome?: string;
  alertarPorVolume?: boolean;
  /** O card resumo aparece com mais pastas do que isto. */
  limiteVolume?: number;
  responsavelAlertaVolume?: string;
  responsavelAlertaVolumeNome?: string;
  /** Formato anterior do resumo de lote: só é lido (ver `migrarGatilhos`). */
  modoAcionamento?: "individual" | "lote_volume";
  alertaId?: string;
  alertaNome?: string;
}

/** O SLA em vigor, em dias úteis: o do card ou, sem ele, o do catálogo. null = sem SLA. */
export const slaDaRegra = (r: Pick<DadosRegra, "codigo" | "slaDiasUteis">): number | null => (r.slaDiasUteis ?? etapaDoCatalogo(r.codigo)?.slaDias) || null;

/** Converte o formato anterior (`modoAcionamento`) nos gatilhos independentes. */
export function migrarGatilhos<T extends Partial<DadosRegra>>({ modoAcionamento, alertaId, alertaNome, ...dados }: T) {
  if (modoAcionamento !== "lote_volume") return dados;
  return { cardNaEntrada: false, alertarPorVolume: true, responsavelAlertaVolume: alertaId ?? "", responsavelAlertaVolumeNome: alertaNome ?? "", ...dados };
}

/** Os gatilhos em vigor. `dias` e `volume` valem 0 quando desligados. */
export function gatilhos(regra: Partial<DadosRegra>) {
  const r: Partial<DadosRegra> = migrarGatilhos(regra);
  return {
    naEntrada: r.cardNaEntrada !== false,
    dias: r.alertarPorDias ? (r.diasParaAlerta ?? 0) : 0,
    volume: r.alertarPorVolume ? (r.limiteVolume ?? 0) : 0,
  };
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
  /** Só no card principal de uma etapa que não está no catálogo base. */
  nomeEtapa?: string;
  criadaAutomaticamente?: boolean;
  /** false até o gestor salvar o card. */
  revisadaPeloGestor?: boolean;
}

export const etapaParaRevisar = (r: Regra) => r.id === r.codigo && r.criadaAutomaticamente === true && r.revisadaPeloGestor === false;

/**
 * Põe em uso as etapas novas que estão nas regras lidas. `emPastas` são etapas de pastas que podem não
 * ter mais regra: entram com um nome genérico, para nenhum card sumir da fila.
 */
export function sincronizarEtapas(regras: Regra[], emPastas: string[] = []): void {
  redefinirEtapas(regras.flatMap((r) => (r.id === r.codigo && r.nomeEtapa ? [{ codigo: r.codigo, nome: r.nomeEtapa }] : [])));
  registrarEtapas(emPastas.filter((c) => !etapaDoCatalogo(c)).map((codigo) => ({ codigo, nome: "Etapa sem cadastro" })));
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
export function novoCard({ origem: _, nomeEtapa: _nome, criadaAutomaticamente: _auto, revisadaPeloGestor: _rev, ...principal }: Regra): Regra {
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
  const etapa = etapaDoCatalogo(codigo) ?? etapaNova(codigo, "Etapa sem cadastro");
  return {
    id: codigo,
    codigo,
    praca: "",
    produto: "",
    cargo: cargoDaEtapa(codigo, etapa.cargo),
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
  const g: Partial<DadosRegra> = migrarGatilhos(d as Partial<DadosRegra>);
  const inteiro = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : null);
  const diasParaAlerta = inteiro(g.diasParaAlerta, 999);
  const limiteVolume = inteiro(g.limiteVolume, 9999);
  if (g.alertarPorDias && !diasParaAlerta) return "Informe os dias para o alerta (um número inteiro a partir de 1).";
  if (g.alertarPorVolume && !limiteVolume) return "Informe o limite de pastas (um número inteiro a partir de 1).";
  const sla = d.slaDiasUteis as number | undefined;
  if (sla !== undefined && !(Number.isInteger(sla) && sla >= 0 && sla <= 999)) return "Informe o SLA em dias úteis (um número inteiro de 0 a 999).";
  return {
    ...(sla === undefined ? {} : { slaDiasUteis: sla }),
    // Gatilho desligado não grava campo: as regras já salvas continuam iguais.
    ...(g.cardNaEntrada === false ? { cardNaEntrada: false } : {}),
    ...(g.alertarPorDias ? { alertarPorDias: true, diasParaAlerta: diasParaAlerta!, responsavelAlertaDias: texto(g.responsavelAlertaDias, 128), responsavelAlertaDiasNome: "" } : {}),
    ...(g.alertarPorVolume ? { alertarPorVolume: true, limiteVolume: limiteVolume!, responsavelAlertaVolume: texto(g.responsavelAlertaVolume, 128), responsavelAlertaVolumeNome: "" } : {}),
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
  const acionamento = (d: DadosRegra) => {
    const g = gatilhos(d);
    const m: Partial<DadosRegra> = migrarGatilhos(d);
    const quem = (nome?: string) => nome || "responsável da etapa";
    return [
      g.naEntrada && "card na entrada",
      g.dias > 0 && `alerta com ${g.dias} dias (${quem(m.responsavelAlertaDiasNome)})`,
      g.volume > 0 && `resumo acima de ${g.volume} pastas (${quem(m.responsavelAlertaVolumeNome)})`,
    ].filter(Boolean).join(" + ") || "nenhum gatilho";
  };
  const prazo = (d: DadosRegra) => (slaDaRegra(d) ? `${slaDaRegra(d)} dias úteis` : "sem SLA");
  troca("SLA", prazo(antes), prazo(depois));
  troca("Gatilhos", acionamento(antes), acionamento(depois));
  if (antes.acao.trim() !== depois.acao.trim()) itens.push("Texto do que o colaborador faz");
  if ((antes.sugestaoIA ?? "").trim() !== (depois.sugestaoIA ?? "").trim()) itens.push("Sugestão da IA");
  for (const m of modosDaEtapa(depois.codigo)) {
    if ((antes.mensagens[m.id] ?? "").trim() !== (depois.mensagens[m.id] ?? "").trim()) {
      itens.push(m.id === "padrao" ? "Mensagem ao corretor" : `Mensagem “${m.nome}”`);
    }
  }
  return itens.join("; ") || "Salvo sem mudanças";
}
