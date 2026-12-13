// Quem recebe uma pasta e o que falar, a partir das regras do Painel de Controle das 26 Etapas.
// Módulo puro: usado pelo Kanban, pelo servidor e pelos testes.
import { chaveNome, ehGeral, regraPadrao, type Regra } from "@/lib/etapas/regras";
import { etapaDoCatalogo, type CargoRegra } from "@/lib/etapas/catalogo";
import { PRACAS_OFICIAIS } from "@/lib/pracas";
import { PARAMETROS_PADRAO, reais, type Parametros } from "@/lib/parametros";

export interface Pasta {
  /** "2.05" ou "2.05 - Crédito Aprovado". */
  etapa: string;
  produto?: string | null;
  praca?: string | null;
  cliente?: string | null;
  unidade?: string | null;
  observacao?: string | null;
  financiamento?: string | null;
}

export interface Roteamento {
  regra: Regra;
  /** 1 = praça + produto; 2 = só praça; 3 = só produto; 4 = geral. */
  prioridade: 1 | 2 | 3 | 4;
}

export const codigoDaEtapa = (etapa: string) => etapa.trim().match(/^\d+\.\d+/)?.[0] ?? "";

/** Distribuição oficial: empreendimentos de cada praça (nomes como `chaveNome` os deixa). */
const PRACA_DO_PRODUTO: [string, string][] = [
  ["morada vitoria", "Vitória"],
  ["vista arvoredo", "Vila Velha"],
  ["vista aracas", "Vila Velha"],
  ["passeio aguas", "Vila Velha"],
  ["vista colibris", "Serra"],
  ["vista tropical", "Serra"],
  ["colina amoras", "Serra"],
];

export const ASSISTENTE_DA_PRACA: Record<string, string> = {
  Serra: "Eliane",
  "Vila Velha": "Andressa",
  Vitória: "Catharina",
  "Jardim Camburi": "Catharina",
};
export const ANALISTA_PADRAO = "Paulo";

/**
 * A praça de uma pasta: o empreendimento manda; depois o catálogo; por último o que veio na planilha
 * (reconhecendo uma praça oficial dentro do texto, como "Loja Serra").
 */
export function pracaDaPasta(produto: string, naPlanilha: string, empreendimentos: { nome: string; praca: string }[] = []): string {
  const chave = chaveNome(produto);
  const doProduto = PRACA_DO_PRODUTO.find(([nome]) => chave.includes(nome))?.[1];
  if (doProduto) return doProduto;
  const texto = empreendimentos.find((e) => chaveNome(e.nome) === chave)?.praca || naPlanilha;
  // "Jardim Camburi" fica em Vitória: o nome mais específico é testado primeiro.
  const oficial = [...PRACAS_OFICIAIS].sort((a, b) => b.length - a.length).find((p) => chaveNome(texto).includes(chaveNome(p)));
  return oficial ?? texto.trim();
}

/** Quem cuida quando a regra não fixa uma pessoa. "" = fila do cargo. */
export function responsavelPadrao(cargo: CargoRegra, praca: string): string {
  if (cargo === "analista") return ANALISTA_PADRAO;
  return cargo === "assistente" ? ASSISTENTE_DA_PRACA[praca] ?? "" : "";
}

/**
 * Vale o card mais específico da etapa: 1) praça e produto; 2) praça; 3) produto; 4) Todas/Todos
 * (ou o texto do catálogo, se nenhum card salvo for geral). null = etapa fora das 26.
 */
export function rotearPasta(
  regras: Regra[],
  pasta: Pasta,
  /** Catálogo: a praça de um empreendimento vale mais que a que vier na pasta. */
  empreendimentos: { nome: string; praca: string }[] = []
): Roteamento | null {
  const codigo = codigoDaEtapa(pasta.etapa);
  if (!etapaDoCatalogo(codigo)) return null;
  const produto = chaveNome(pasta.produto ?? "");
  const praca = chaveNome(empreendimentos.find((e) => chaveNome(e.nome) === produto)?.praca || pasta.praca || "");
  const daEtapa = regras.filter((r) => r.codigo === codigo);
  // Card com praça ou produto preenchido só serve se bater com a pasta.
  const achar = (comPraca: boolean, comProduto: boolean) =>
    daEtapa.find((r) => {
      const p = chaveNome(r.praca);
      const e = chaveNome(r.produto);
      return (comPraca ? !!p && p === praca : !p) && (comProduto ? !!e && e === produto : !e);
    });
  const niveis = [
    [true, true],
    [true, false],
    [false, true],
  ] as const;
  for (const [i, [comPraca, comProduto]] of niveis.entries()) {
    const regra = achar(comPraca, comProduto);
    if (regra) return { regra, prioridade: (i + 1) as 1 | 2 | 3 };
  }
  return { regra: daEtapa.find(ehGeral) ?? regraPadrao(codigo), prioridade: 4 };
}

// "Conforme conversamos por telefone, " e variações, para tirar quando não houve ligação.
const FRASE_LIGACAO =
  /(?:conforme|como)\s+(?:nós\s+)?(?:conversamos|falamos|combinamos|alinhamos)(?:\s+agora\s+há\s+pouco)?\s+(?:por\s+telefone|na\s+(?:nossa\s+)?ligação|ao\s+telefone)\s*[,:;.]?\s*|formalizando\s+(?:a\s+)?nossa\s+(?:conversa|ligação)(?:\s+por\s+telefone)?(?=\s*[,:;.]|\s+sobre)\s*[,:;.]?\s*/gi;

/** Palavras que passam a minúscula quando a frase da ligação entra antes delas (nomes ficam como estão). */
const MINUSCULAS = new Set(["a", "o", "as", "os", "há", "na", "no", "sobre", "estamos", "passando", "identificamos", "precisamos", "vamos", "segue", "seguem", "ainda", "consegue", "solicitamos"]);

const maiusculaInicial = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Sem ligação, nenhuma frase que dê a entender que houve uma. Com ligação, ela entra logo depois da
 * saudação.
 */
export function aplicarLigacao(mensagem: string, falouPorTelefone: boolean): string {
  const limpa = mensagem
    .replace(FRASE_LIGACAO, "")
    // Recompõe a maiúscula do começo da frase que ficou.
    .replace(/(^|[.!?]\s+|\n)(\p{Ll})/gu, (_, antes: string, letra: string) => antes + letra.toUpperCase());
  if (!falouPorTelefone) return limpa;

  const saudacao = limpa.match(/(?:^|\n)(?:olá|oi|bom dia|boa tarde|boa noite)[^.!?\n]*[.!?]\s*/i);
  const corte = saudacao ? saudacao.index! + saudacao[0].length : 0;
  const resto = limpa.slice(corte);
  const primeira = resto.match(/^\p{L}+/u)?.[0] ?? "";
  const continuacao = MINUSCULAS.has(primeira.toLowerCase()) ? resto.charAt(0).toLowerCase() + resto.slice(1) : maiusculaInicial(resto);
  return `${limpa.slice(0, corte)}Conforme conversamos por telefone, ${continuacao}`;
}

/** A mensagem da regra, com os dados da pasta e os parâmetros comerciais. */
export function montarMensagem(
  regra: Pick<Regra, "mensagens">,
  pasta: Pasta,
  opcoes: { modo?: string; falouPorTelefone?: boolean; parametros?: Parametros } = {}
): string {
  const { modo, falouPorTelefone = false, parametros = PARAMETROS_PADRAO } = opcoes;
  let modelo = (modo && regra.mensagens[modo]) || Object.values(regra.mensagens)[0] || "";
  modelo = aplicarLigacao(modelo, falouPorTelefone);
  const observacao = pasta.observacao?.trim() ?? "";
  // Sem observação, o bloco "Observação:" some por inteiro.
  if (!observacao) modelo = modelo.replace(/\n*(?:Observação:\s*)?\{observacao\}/g, "");

  const valores: Record<string, string> = {
    "{cliente}": pasta.cliente?.trim() || "cliente",
    "{empreendimento}": pasta.produto?.trim() || "empreendimento não informado",
    "{unidade}": pasta.unidade?.trim() || "não informada",
    "{financiamento}": pasta.financiamento?.trim() || "financiamento não informado",
    "{taxaMCMV}": reais(parametros.taxaAssinaturaMCMV),
    "{taxaSBPE}": reais(parametros.taxaAssinaturaSBPE),
    "{observacao}": observacao,
  };
  // Uma passada só: o que vier dentro da observação não é tratado como placeholder.
  return modelo
    .replace(/\{(?:cliente|empreendimento|unidade|financiamento|taxaMCMV|taxaSBPE|observacao)\}/g, (m) => valores[m])
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
