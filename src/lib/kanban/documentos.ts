// Checklist de documentos do card: a lista básica (editada no Painel do Administrador) e o que a observação da pasta pede a mais.
// Módulo puro: usado pela tela, pelo servidor e pelos testes.
import { cadastroAnalisado } from "@/lib/etapas/mensagens";
import { normalize } from "@/lib/utils/texto";

export interface Documento {
  id: string;
  texto: string;
  /** Pedido só desta pasta, lido da observação (ou apontado pela IA). */
  daObservacao?: boolean;
  /** Adicionado à mão neste card. */
  manual?: boolean;
  /** Está em `documentosEspecificos`: pode ser retirado. */
  removivel?: boolean;
}

// Tarefas genéricas do checklist antigo: não são documento nem pendência, mesmo se gravadas.
const GENERICOS = /^(conferir (o )?cadastro( no portal)?|conferir (os )?documentos( anexados)?|virar (a )?pasta( para 0\.99( \/ cobrar virada)?)?)\.?$/;

/** Item gravado em `documentosEspecificos`: vale só para o card. */
export interface ItemEspecifico {
  id: string;
  texto: string;
  criadoEm: string;
  autorNome: string;
  /** Ausente = adicionado à mão. */
  origem?: "manual" | "ia";
  /** Importação que levou a IA a criar o item. */
  importId?: string;
}

/** A "Documentação Básica" que a equipe já usava no sistema anterior: o padrão da lista editável. */
export const DOCUMENTOS_BASICOS: Documento[] = [
  { id: "ficha_morar", texto: "Ficha da Morar (não precisa de assinatura)" },
  { id: "autorizacao_pesquisa", texto: "Ficha de Autorização para Pesquisa Cadastral (assinada)" },
  { id: "identificacao", texto: "Documento de Identificação (RG/CNH)" },
  { id: "estado_civil", texto: "Certidão de Estado Civil" },
  { id: "residencia", texto: "Comprovante de Residência" },
  { id: "renda", texto: "Comprovante de Renda" },
  { id: "carteira", texto: "Carteira de Trabalho" },
  { id: "fgts", texto: "Extrato de FGTS" },
];

/** Um item da lista básica como fica gravado. */
export interface DocumentoBasico {
  id: string;
  titulo: string;
  /** Desativado continua na lista, mas não entra em checklist nem mensagem. */
  ativo: boolean;
  ordem: number;
}

export const MAXIMO_DE_BASICOS = 40;
export const LIMITE_DO_TITULO = 120;

export const listaPadrao = (): DocumentoBasico[] => DOCUMENTOS_BASICOS.map((d, i) => ({ id: d.id, titulo: d.texto, ativo: true, ordem: i + 1 }));

/** A lista recebida, limpa e em ordem. Texto = o que está errado nela. */
export function lerDocumentosBasicos(bruto: unknown): DocumentoBasico[] | string {
  if (!Array.isArray(bruto)) return "Lista de documentos inválida.";
  if (bruto.length > MAXIMO_DE_BASICOS) return `A lista aceita até ${MAXIMO_DE_BASICOS} documentos.`;
  const itens: (DocumentoBasico & { posicao: number })[] = [];
  const ids = new Set<string>();
  const titulos = new Set<string>();
  for (const [posicao, cru] of bruto.entries()) {
    const d = (cru ?? {}) as Partial<DocumentoBasico>;
    const titulo = typeof d.titulo === "string" ? d.titulo.replace(/\s+/g, " ").trim() : "";
    if (!chave(titulo)) return "Há um documento sem nome.";
    if (titulo.length > LIMITE_DO_TITULO) return `O nome de um documento passa de ${LIMITE_DO_TITULO} caracteres.`;
    if (typeof d.id !== "string" || !/^[a-z0-9_-]{1,60}$/.test(d.id) || ids.has(d.id)) return "A lista tem um item inválido ou repetido.";
    if (titulos.has(chave(titulo))) return `"${titulo}" está repetido na lista.`;
    ids.add(d.id);
    titulos.add(chave(titulo));
    itens.push({ id: d.id, titulo, ativo: d.ativo !== false, ordem: typeof d.ordem === "number" ? d.ordem : posicao + 1, posicao });
  }
  return itens.sort((a, b) => a.ordem - b.ordem || a.posicao - b.posicao).map(({ posicao: _, ...d }, i) => ({ ...d, ordem: i + 1 }));
}

// A lista em vigor. Como o catálogo de etapas: o servidor e a tela a carregam do banco antes de usar.
let emVigor = listaPadrao();

/** Lista ausente ou inválida volta ao padrão. */
export function definirDocumentosBasicos(bruto: unknown): void {
  const lida = lerDocumentosBasicos(bruto);
  emVigor = typeof lida === "string" ? listaPadrao() : lida;
}

/** Os itens ativos, na ordem configurada. */
export const documentosBasicos = (): Documento[] => emVigor.filter((d) => d.ativo).map((d) => ({ id: d.id, texto: d.titulo }));

/** Etapas de análise e conferência documental, onde a lista básica aparece. */
export const ETAPAS_COM_DOCUMENTOS = ["0.01", "0.04", "0.07", "0.80", "0.99", "1.17", "3.10", "3.11", "5.04"];

// Onde começa o nome de um documento.
const CABECAS = /^(comprovantes?|certidao|certidoes|declaracao|declaracoes|extratos?|averbacao|termo|recibo|guia|procuracao|darf|holerites?|contracheques?|decore|laudo|irpf|cartas?|informe|cnis)$/;
// "Carta na manga" e "carta de boas-vindas" não são documentos do cliente.
const CARTA = /^cartas? (de |da |do )?(concessao|anuencia|quitacao|exoneracao|emprego|correcao|beneficio|aposentadoria)/;
// Cabeças que sozinhas não dizem qual é o documento.
const PEDEM_COMPLEMENTO = /^(comprovantes?|certidao|certidoes|declaracao|declaracoes|extratos?|averbacao|termo|recibo|guia|cartas?|informe)$/;
// Onde o nome do documento termina.
const FIM = new Set(
  "fazendo constando constar informando caso para pra pro que foi esta estao pois porque porem mas no na nos nas ao aos pelo pela aguardando pendente pendentes ainda anexar anexado anexada enviar enviado enviada envio falta faltam faltando favor ate apos antes se ja nao ser sera sendo consta constam solicitar solicitado precisa precisamos cobrar apresentar regularizar conforme via sem".split(" ")
);
const LIGACOES = new Set("de do da dos das o a os as um uma com em".split(" "));
// Citando outra pessoa, o documento é outro, mesmo com o mesmo nome do básico.
const DE_TERCEIRO = /fiador|conjuge|segundo|2o|2 proponente|dependente|companheir|filh|esposa|marido|\bpai\b|\bmae\b|vendedor/;
// O que já está na lista básica (quando é do próprio cliente).
// Cada um só vale enquanto o item correspondente estiver ativo na lista.
const NO_BASICO: [RegExp, string][] = [
  [/^comprovantes? (de )?(residencia|endereco)/, "residencia"],
  [/^comprovantes? (de )?renda/, "renda"],
  [/^(holerites?|contracheques?)/, "renda"],
  [/^extratos? (de |do )?fgts/, "fgts"],
  [/^certid(ao|oes) (de )?(estado civil|casamento|nascimento)(?!.*(averba|obito|negativa))/, "estado_civil"],
];

/** Comparação sem acento, plural das cabeças nem palavras de ligação. */
export const chave = (texto: string) =>
  normalize(texto.normalize("NFKD"))
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(" ")
    .filter((p) => p && !LIGACOES.has(p))
    .join(" ");

const emMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** O portal de origem exporta o texto com resíduo de HTML, frases coladas e abreviações. */
export const arrumar = (texto: string) =>
  texto
    .replace(/&#?\w*;/g, " ")
    .replace(/(\p{Ll})(\p{Lu}\p{Ll})/gu, "$1. $2")
    .replace(/(\p{Lu}{4,})(\p{Lu}\p{Ll})/gu, "$1. $2")
    // Marcador de lista grudado no que veio antes: "dívida3- Quitação", "20253- Extrato".
    .replace(/(\p{L}|\d{4})\d{1,2}\s?-\s(?=\p{Lu})/gu, "$1. ")
    .replace(/\bref\.?\s+(?:ao|a|à)(?=\s)/gi, "referente")
    .replace(/\bcomp\.?(?=\s+de\s)/gi, "comprovante");

// "Apresentar o IR": sem pedido por perto, "IR" costuma ser só informação ("DECLARA IR: SIM").
const PEDIDO_DE_IR = /(?:apresentar|anexar|enviar|falta|pendente)\s+(?:o\s+|a\s+)?(?:(?:declaracao|copia)\s+(?:completa\s+)?(?:do\s+)?)?ir(?:pf)?\b/;

/** Sem o nome do cliente no fim ("Extratos bancários de FULANO DE TAL") e sem gritar. */
function limparNome(nome: string): string {
  const gritado = !/\p{Ll}/u.test(nome);
  const semPessoa = gritado ? nome : nome.replace(/\s+(?:de|do|da)\s+\p{Lu}{3,}(?:\s+\p{Lu}{2,})+.*$/u, "");
  const limpo = semPessoa.replace(/[\s\-–/\\]+$/, "");
  return gritado ? limpo.toLowerCase().replace(/\b(ir|irpf|fgts|ctps|darf|conres|serasa|scr|rg|cnh|cpf|decore)\b/g, (s) => s.toUpperCase()) : limpo;
}

/** Nomes de documentos citados nos textos (observações e motivos), sem repetir e sem os básicos. */
export function documentosDaObservacao(textos: string[], semBasicos = true): string[] {
  const achados: { chave: string; texto: string }[] = [];
  const basicos = documentosBasicos();
  const jaNaLista = (simples: string, comparar: string) =>
    basicos.some((b) => chave(b.texto) === comparar) || NO_BASICO.some(([r, id]) => r.test(simples) && basicos.some((b) => b.id === id));
  for (const texto of textos) {
    // "e", "ou" e a pontuação separam um documento do outro.
    for (const trecho of arrumar(texto).split(/[,.;:()[\]\n\r·|!?•*]+|\s[-–—+]\s|\s(?:e|E|ou|OU)\s|\s?\+\s?/)) {
      const palavras = trecho.split(/\s+/).filter(Boolean);
      const limpas = palavras.map((p) => normalize(p).replace(/[^a-z0-9]+/g, ""));
      const inicio = limpas.findIndex((p) => CABECAS.test(p));
      if (inicio < 0) {
        if (PEDIDO_DE_IR.test(normalize(trecho)) && !achados.some((a) => /\bir(pf)?\b|imposto renda/.test(a.chave))) {
          achados.push({ chave: chave("Declaração de IR"), texto: "Declaração de IR" });
        }
        continue;
      }
      let fim = inicio + 1;
      while (fim < palavras.length && fim - inicio < 7 && !FIM.has(limpas[fim])) fim++;
      while (fim > inicio + 1 && LIGACOES.has(limpas[fim - 1])) fim--;
      if (fim - inicio === 1 && PEDEM_COMPLEMENTO.test(limpas[inicio])) continue;

      const nome = limparNome(palavras.slice(inicio, fim).join(" ").replace(/["'“”*]+/g, ""));
      if (/^certid(ao|oes) (do|da) client/.test(normalize(nome))) continue;
      const comparar = chave(nome);
      const simples = normalize(nome);
      if (/^cartas?\b/.test(simples) && !CARTA.test(simples)) continue;
      if (semBasicos && !DE_TERCEIRO.test(simples) && jaNaLista(simples, comparar)) continue;
      // Se um nome está contido no outro, fica o mais completo.
      const igual = achados.findIndex((a) => ` ${a.chave} `.includes(` ${comparar} `) || ` ${comparar} `.includes(` ${a.chave} `));
      if (igual < 0) achados.push({ chave: comparar, texto: emMaiuscula(nome) });
      else if (comparar.length > achados[igual].chave.length) achados[igual] = { chave: comparar, texto: emMaiuscula(nome) };
    }
  }
  return achados.map((a) => a.texto);
}

// Itens da lista básica que a observação costuma citar só pelo apelido ("falta o RG").
const APELIDOS: [RegExp, string][] = [
  [/\b(rg|cnh)\b/, "Documento de Identificação (RG/CNH) atualizado"],
  [/\b(ctps|carteira (de )?trabalho)\b/, "Carteira de Trabalho atualizada"],
  [/\bficha (cadastral|da morar|morar)\b/, "Ficha da Morar atualizada"],
  [/\bautorizacao (de |para )?pesquisa\b/, "Ficha de Autorização para Pesquisa Cadastral atualizada"],
];
const PEDE = /\b(pendencia|pendente|falta|faltam|faltando|apresentar|anexar|enviar|reenviar|atualizar|regularizar|providenciar)\b/;

function citadosPeloApelido(textos: string[]): string[] {
  const trechos = textos.flatMap((t) => normalize(t).split(/[.;\n\r]+/)).filter((t) => PEDE.test(t));
  return APELIDOS.filter(([r]) => trechos.some((t) => r.test(t))).map(([, nome]) => nome);
}

export const idDoExtra = (texto: string) => `obs:${chave(texto)}`;

interface PastaComTextos {
  etapa: string;
  observacao: string;
  motivo?: string;
  historicoImportacoes: { etapa?: string; observacao: string }[];
  /** Apontados pela IA. */
  documentosExtras?: string[];
  documentosEspecificos?: ItemEspecifico[];
}

/**
 * O checklist de documentos da pasta. Os itens da observação saem de todo o histórico: não somem
 * quando a planilha seguinte traz outro texto.
 */
export function documentosDaPasta(p: PastaComTextos): Documento[] {
  // Depois da análise do correspondente, a lista básica sai do checklist e só a observação cobra.
  const analisado = cadastroAnalisado(p.etapa);
  const comBasicos = !analisado && ETAPAS_COM_DOCUMENTOS.includes(p.etapa);
  const basicos = comBasicos ? documentosBasicos() : [];
  const antigos = p.historicoImportacoes.map((h) => h.observacao);
  const atuais = [p.motivo ?? "", p.observacao];
  // Sem a lista básica, um básico pedido agora precisa aparecer; o do histórico, não.
  const lidos = comBasicos
    ? documentosDaObservacao([...antigos, ...atuais])
    : [...documentosDaObservacao(antigos), ...documentosDaObservacao(atuais, false), ...(analisado ? citadosPeloApelido(atuais) : [])];
  const extras = new Map<string, Documento>();
  for (const texto of [...lidos, ...(p.documentosExtras ?? [])]) {
    const id = idDoExtra(texto);
    if (!extras.has(id)) extras.set(id, { id, texto, daObservacao: true });
  }
  for (const { id, texto, origem } of p.documentosEspecificos ?? []) {
    const daIA = origem === "ia";
    extras.set(id, { id, texto: extras.get(id)?.texto ?? texto, ...(daIA ? { daObservacao: true } : { manual: true }), removivel: true });
  }
  return [...basicos, ...[...extras.values()].filter((d) => !GENERICOS.test(normalize(d.texto).trim()))];
}
