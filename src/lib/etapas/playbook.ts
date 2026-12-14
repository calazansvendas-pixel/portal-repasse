// Playbook da equipe: narra, a partir das regras salvas, quem pega cada etapa, o que faz e para quem
// passa. Os nomes saem do mesmo roteamento do Kanban; nada aqui é escrito à mão. Módulo puro.
// Os textos usam *negrito* no formato do WhatsApp; a tela converte.
import { ETAPAS_26, etapaDoCatalogo, nomeDoCargoRegra, rotuloDaEtapa } from "./catalogo";
import { modosDaEtapa } from "./mensagens";
import { ehGeral, gatilhos, migrarGatilhos, responsavelPadrao, slaDaRegra, type Regra } from "./regras";
import { PRACAS_OFICIAIS } from "@/lib/pracas";
import { rotearPasta } from "@/lib/services/taskRouter";

export interface FichaDoCard {
  rotulo: string;
  linhas: [string, string][];
  regraDoGestor: string;
  mensagens: { nome: string; texto: string }[];
}

export interface EtapaDoPlaybook {
  codigo: string;
  titulo: string;
  narrativa: string[];
  /** Uma linha para o resumo do WhatsApp. */
  resumo: string;
  fichas: FichaDoCard[];
}

export interface Comando {
  nome: string;
  etapas: string[];
  alertas: string[];
}

export interface Playbook {
  emitidoEm: string;
  abertura: string[];
  comando: Comando[];
  etapas: EtapaDoPlaybook[];
}

const primeiroNome = (nome = "") => nome.trim().split(/\s+/)[0] ?? "";
const semNegrito = (texto: string) => texto.replace(/\*/g, "");

/** "Serra, Vitória e Jardim Camburi". */
export const listar = (itens: string[]) => (itens.length < 2 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);

interface Dono {
  nome: string;
  pracas: string[];
}

/** Quem a fila indica em cada praça, e com qual card. */
function porPraca(codigo: string, cards: Regra[]) {
  return PRACAS_OFICIAIS.map((praca) => {
    const regra = rotearPasta(cards, { etapa: codigo, praca })!.regra;
    const nome = primeiroNome(regra.colaboradorNome) || responsavelPadrao(regra.cargo, praca, codigo) || `fila de ${nomeDoCargoRegra(regra.cargo)}`;
    return { praca, nome, regra };
  });
}

function donos(codigo: string, cards: Regra[]): Dono[] {
  const mapa = new Map<string, string[]>();
  for (const { nome, praca } of porPraca(codigo, cards)) mapa.set(nome, [...(mapa.get(nome) ?? []), praca]);
  return [...mapa].map(([nome, pracas]) => ({ nome, pracas }));
}

const textoDonos = (lista: Dono[]) =>
  lista.length === 1 ? `*${lista[0].nome}* (todas as praças)` : listar(lista.map((d) => `*${d.nome}* (${listar(d.pracas)})`));

const nomeDoDestino = (destino: string) => (etapaDoCatalogo(destino) ? rotuloDaEtapa(destino) : destino);

const prazo = (r: Regra) => {
  const sla = slaDaRegra(r);
  return sla ? `${sla} ${sla === 1 ? "dia útil" : "dias úteis"}` : "";
};

function alarmes(r: Regra, donosDoCard: string): string[] {
  const g = gatilhos(r);
  const m = migrarGatilhos(r) as Partial<Regra>;
  const quem = (nome?: string) => (nome ? `*${primeiroNome(nome)}*` : donosDoCard);
  return [
    g.naEntrada ? "o card nasce assim que a pasta entra na etapa" : "a pasta entra sem card avulso",
    g.dias > 0 ? `despertador de pasta parada: com ${g.dias} dias úteis na etapa, o alerta vai para ${quem(m.responsavelAlertaDiasNome)}` : "",
    g.volume > 0 ? `alerta de volume: com mais de ${g.volume} pastas acumuladas, o resumo vai para ${quem(m.responsavelAlertaVolumeNome)}` : "",
  ].filter(Boolean);
}

/** Por que a etapa pesa, pela fase da esteira. */
const FASES: Record<string, string> = {
  "0": "É a porta de entrada: cadastro e documento resolvidos aqui não voltam como retrabalho mais na frente.",
  "1": "Documento faltando segura todo o resto: enquanto não chega, a análise não anda.",
  "2": "É a fase de crédito: cada dia parado esfria o cliente e o corretor.",
  "3": "É o acerto do fluxo e a análise interna: sem isso o contrato não sai.",
  "4": "É o crédito pela financeira Direto: fluxo alinhado cedo evita perder a condição aprovada.",
  "5": "É contrato e sinal: aqui a venda se confirma ou se perde.",
  "9": "É o fechamento: pendência que sobra aqui é venda que não se encerra.",
};

/** Etapas cujo peso não é o da fase. */
const POR_ETAPA: Record<string, string> = {
  "0.04": "Apontamento não resolvido trava a análise: sem a baixa, o crédito não anda.",
  "0.15": "É o registro do crédito aprovado que não seguiu: bem guardado, facilita retomar o cliente.",
  "0.80": "Pasta parada em tratativa comercial é venda travada: a meta é zerar esta etapa.",
  "0.99": "É o filtro de entrada da análise: o que passa daqui segue para o crédito.",
};

/** O primeiro parágrafo da regra do gestor (o checklist fica na ficha do card). */
const essencial = (acao: string) => semNegrito(acao.split(/\n\s*\n|\n(?=1\. )/)[0].replace(/[ \t]+/g, " ").trim());

function diferencas(base: Regra, outra: Regra, cards: Regra[]): string {
  const itens: string[] = [];
  if (prazo(outra) !== prazo(base)) itens.push(prazo(outra) ? `o prazo é de ${prazo(outra)}` : "não há SLA");
  for (const [campo, rotulo] of [["proximaEtapa", "a próxima etapa é"], ["seNaoContinuar", "o desvio é"]] as const) {
    if (outra[campo] !== base[campo]) itens.push(`${rotulo} ${outra[campo] ? nomeDoDestino(outra[campo]) : "o encerramento"}`);
  }
  const g = (r: Regra) => alarmes(r, textoDonos(donos(r.codigo, cards))).join("; ");
  if (g(outra) !== g(base)) itens.push(g(outra));
  if (essencial(outra.acao) !== essencial(base.acao) && essencial(outra.acao)) itens.push(`a orientação é: “${essencial(outra.acao)}”`);
  return itens.join("; ");
}

function ficha(r: Regra): FichaDoCard {
  const g = gatilhos(r);
  const m = migrarGatilhos(r) as Partial<Regra>;
  const automaticos = [...new Set(PRACAS_OFICIAIS.map((p) => responsavelPadrao(r.cargo, p, r.codigo)).filter(Boolean))];
  const alvo = (nome?: string) => nome || "mesmo colaborador da etapa";
  return {
    rotulo: ehGeral(r) ? "Regra Geral" : [r.praca, r.produto].filter(Boolean).join(" · "),
    linhas: [
      ["Praça / Produto", `${r.praca || "Todas"} / ${r.produto || "Todos"}`],
      ["Cargo", nomeDoCargoRegra(r.cargo)],
      [
        "Colaborador",
        r.colaboradorNome ||
          (r.praca ? responsavelPadrao(r.cargo, r.praca, r.codigo) : automaticos.join(" / ")) ||
          `fila de ${nomeDoCargoRegra(r.cargo)}`,
      ],
      ["SLA", prazo(r) || "sem SLA"],
      ["Próxima etapa", r.proximaEtapa ? nomeDoDestino(r.proximaEtapa) : "Encerramento"],
      ["Se não continuar", r.seNaoContinuar ? nomeDoDestino(r.seNaoContinuar) : "não se aplica"],
      ["Card na entrada", g.naEntrada ? "ligado" : "desligado"],
      ["Alerta de dias", g.dias > 0 ? `${g.dias} dias úteis → ${alvo(m.responsavelAlertaDiasNome)}` : "desligado"],
      ["Alerta de volume", g.volume > 0 ? `acima de ${g.volume} pastas → ${alvo(m.responsavelAlertaVolumeNome)}` : "desligado"],
    ],
    regraDoGestor: r.acao.trim() || "(sem texto)",
    mensagens: modosDaEtapa(r.codigo).map((modo) => ({ nome: modo.nome, texto: (r.mensagens[modo.id] ?? "").trim() || "(sem modelo)" })),
  };
}

const peso = (r: Regra) => (r.ultimaAlteracao ? 2 : 0) + (r.id === r.codigo ? 1 : 0);

function narrar(codigo: string, cards: Regra[], primeira: boolean): EtapaDoPlaybook {
  const titulo = rotuloDaEtapa(codigo);
  const daEtapa = cards.filter((r) => r.codigo === codigo);
  const distribuicao = porPraca(codigo, cards);
  const quem = donos(codigo, cards);
  // Os cards em uso, do que atende mais praças para o que atende menos.
  // O texto padrão tem o mesmo id do card principal: a praça do card é que separa os dois.
  const chave = (r: Regra) => `${r.id}|${r.praca}`;
  const usados = [...new Map(distribuicao.map((d) => [chave(d.regra), d.regra])).values()]
    .map((regra) => ({ regra, pracas: distribuicao.filter((d) => chave(d.regra) === chave(regra)).map((d) => d.praca) }))
    // Primeiro o que o gestor salvou (o principal antes), depois o que atende mais praças.
    .sort((a, b) => peso(b.regra) - peso(a.regra) || b.pracas.length - a.pracas.length);
  const base = usados[0].regra;
  const nomes = textoDonos(quem);

  const narrativa = [
    primeira ? `Tudo começa na etapa *${titulo}*. O bastão sai na mão de ${nomes}.` : `Na etapa *${titulo}*, quem segura o bastão é ${nomes}.`,
  ];
  if (essencial(base.acao)) narrativa.push(`O que precisa acontecer: ${essencial(base.acao)}`);

  const proxima = base.proximaEtapa;
  const sla = prazo(base);
  const porQue = !proxima && !base.seNaoContinuar ? "Encerrar direito tira a pasta da fila e deixa o quadro mostrando só o que ainda precisa de ação." : (POR_ETAPA[codigo] ?? FASES[codigo.split(".")[0]] ?? "");
  if (porQue) narrativa.push(`Por que importa: ${porQue}`);

  const recebe = (destino: string) => (etapaDoCatalogo(destino) ? `, onde quem assume é ${textoDonos(donos(destino, cards))}` : "");
  if (proxima) {
    narrativa.push(
      `${sla ? `Feito isso em até *${sla}*` : "Feito isso (etapa sem SLA definido)"}, a pasta passa para *${nomeDoDestino(proxima)}*${recebe(proxima)}.` +
        (sla ? " Estourou o prazo, a próxima pessoa começa atrasada." : "")
    );
  } else {
    narrativa.push(`${sla ? `O prazo é de *${sla}*. ` : ""}Aqui a corrida termina: não há próxima etapa configurada.`);
  }
  if (base.seNaoContinuar) {
    narrativa.push(`Se o cliente desistir ou a pasta não puder seguir, o desvio é para *${nomeDoDestino(base.seNaoContinuar)}*${recebe(base.seNaoContinuar)}.`);
  }
  narrativa.push(`Alarmes deste card: ${alarmes(base, nomes).join("; ")}.`);
  const modelo = semNegrito(Object.values(base.mensagens)[0] ?? "").replace(/\s+/g, " ").trim();
  if (modelo) narrativa.push(`Para falar com o corretor, o modelo do card é: “${modelo.length > 220 ? `${modelo.slice(0, 220).trimEnd()}…` : modelo}”`);

  for (const { regra, pracas } of usados.slice(1)) {
    const muda = diferencas(base, regra, cards);
    if (muda) narrativa.push(`Atenção em ${listar(pracas)}${regra.ultimaAlteracao ? "" : " (sem card salvo para a praça, vale o padrão)"}: ${muda}.`);
  }
  // Exceções por produto não aparecem na distribuição por praça.
  for (const r of daEtapa.filter((c) => c.produto)) {
    const nome = primeiroNome(r.colaboradorNome) || "o padrão da praça";
    narrativa.push(`Exceção para o produto ${r.produto}${r.praca ? ` em ${r.praca}` : ""}: quem cuida é *${nome}*.`);
  }

  const destino = proxima ? (etapaDoCatalogo(proxima) ? proxima : nomeDoDestino(proxima)) : "encerra";
  return {
    codigo,
    titulo,
    narrativa,
    resumo: `*${titulo}*${sla ? ` (${slaDaRegra(base)}d)` : ""}: ${quem.length === 1 ? quem[0].nome : quem.map((d) => `${d.nome} (${d.pracas.join(", ")})`).join(" / ")} → ${destino}`,
    fichas: daEtapa.map(ficha),
  };
}

function quadroDeComando(cardsPorEtapa: [string, Regra[]][], colaboradores: string[]): Comando[] {
  const quadro = new Map<string, Comando>(colaboradores.map((n) => [primeiroNome(n), { nome: primeiroNome(n), etapas: [], alertas: [] }]));
  const de = (nome: string) => quadro.get(nome) ?? quadro.set(nome, { nome, etapas: [], alertas: [] }).get(nome)!;
  for (const [codigo, cards] of cardsPorEtapa) {
    for (const d of donos(codigo, cards)) {
      de(d.nome).etapas.push(d.pracas.length === PRACAS_OFICIAIS.length ? codigo : `${codigo} (${d.pracas.join(", ")})`);
    }
    for (const r of cards) {
      const g = gatilhos(r);
      const m = migrarGatilhos(r) as Partial<Regra>;
      if (g.dias > 0 && m.responsavelAlertaDiasNome) de(primeiroNome(m.responsavelAlertaDiasNome)).alertas.push(`${codigo} (parada há ${g.dias} dias)`);
      if (g.volume > 0 && m.responsavelAlertaVolumeNome) de(primeiroNome(m.responsavelAlertaVolumeNome)).alertas.push(`${codigo} (mais de ${g.volume} pastas)`);
    }
  }
  return [...quadro.values()].sort((a, b) => b.etapas.length - a.etapas.length || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** `cards` = o que o painel lista como salvo (`montarPainel`): principal e adicionais de cada etapa. */
export function montarPlaybook(cards: Regra[], colaboradores: string[], emitidoEm: string): Playbook {
  const porEtapa = ETAPAS_26.map(({ codigo }) => [codigo, cards.filter((r) => r.codigo === codigo)] as [string, Regra[]]).filter(([, c]) => c.length);
  // O roteamento das etapas de destino precisa de todos os cards.
  const etapas = porEtapa.map(([codigo], i) => narrar(codigo, cards, i === 0));
  return {
    emitidoEm,
    abertura: [
      "Time, este é o nosso combinado de como uma pasta anda no Portal de Repasse, da entrada até o fechamento. O objetivo é simples: *converter mais rápido*, *nenhuma pasta esquecida* e *responsabilidade clara* por praça e por etapa.",
      "A regra do bastão: quem está com a pasta resolve a sua parte dentro do prazo e entrega para a próxima pessoa. Os prazos são em dias úteis. O Kanban mostra o que é seu; concluiu a ação, registre lá.",
    ],
    comando: quadroDeComando(porEtapa, colaboradores),
    etapas,
  };
}

const semMarca = (t: string) => t.replace(/\*/g, "");

/** O resumo curto, para colar no grupo da equipe. */
export function textoWhatsApp(p: Playbook): string {
  const comando = p.comando.map((c) => `• *${c.nome}*: ${c.etapas.join("; ") || "sem etapa sob sua liderança hoje"}${c.alertas.length ? ` | alertas: ${c.alertas.join("; ")}` : ""}`);
  return [
    "*PLAYBOOK DA EQUIPE · PORTAL DE REPASSE*",
    `_Emitido em ${p.emitidoEm}_`,
    "",
    ...p.abertura,
    "",
    "*QUADRO DE COMANDO*",
    ...comando,
    "",
    "*ESTEIRA (quem pega → para onde vai)*",
    ...p.etapas.map((e) => e.resumo),
  ].join("\n");
}

/** Tudo: abertura, quadro, narrativa e parâmetros de cada card. */
export function textoCompleto(p: Playbook): string {
  const blocos = p.etapas.map((e) =>
    [
      `━━━ ${e.titulo} ━━━`,
      ...e.narrativa,
      ...e.fichas.map((f) =>
        [
          `[Ficha · ${f.rotulo}]`,
          ...f.linhas.map(([k, v]) => `${k}: ${v}`),
          `Regra do Gestor:\n${f.regraDoGestor}`,
          ...f.mensagens.map((m) => `Modelo de mensagem (${m.nome}):\n${m.texto}`),
        ].join("\n")
      ),
    ].join("\n\n")
  );
  const cabecalho = textoWhatsApp(p).split("\n*ESTEIRA")[0];
  return semMarca([cabecalho, "A HISTÓRIA DA ESTEIRA, ETAPA POR ETAPA", ...blocos].join("\n\n"));
}
