// O que a observação atual da pasta pede, em frases curtas, para a mensagem padrão. O texto do CRM
// mistura pedidos com registro interno: só entra o que é claramente pedido ou problema.
// Módulo puro: usado pela tela, pelo servidor e pelos testes.
import { arrumar, chave, documentosBasicos } from "@/lib/kanban/documentos";
import { normalize, semDadosPessoais } from "@/lib/utils/texto";

const PEDIDO = /\b(apresentar|apresnetar|anexar|enviar|reenviar|falta|faltam|faltou|regularizar|providenciar|solicitar que)\b/;
const PROBLEMA = /\b(ajustar|reajustar|ajuste|corrigir|atualizar|preencher|assinar|necessario|precisa|divergencia|diverge|divergente|reprovado|bloqueado|apontamentos?)\b|\bnao (foi )?aprovado\b/;
// Recado entre a equipe, andamento e o que não se diz ao corretor.
const INTERNO =
  /\b(ciente|informad[oa]|enviad[oa]s?|anexad[oa]s?|encaminhad\w*|incluso anexo|deletado|comissao|repasse|equipe|calazans|gerente|boleto|aguardando|resumo|pesquisas|sanad[oa]|ira|nao precisa|nao foi solicitado|analise interna|deixar claro|nao seguira|nao dara|desistiu|cliente nao|unidade (liberada|reservada|ficara|permanecera)|favor (validar|verificar|analisar)|gentileza analisar|segue fluxo|reenviar contrato|cadmut|ciweb|caixaaqui|assessoriac)\b|^(c\.a|a):|\?/;

const SEPARADORES = new RegExp(
  [
    "[\\n\\r;*]+",
    ">{2,}|<{2,}|=>",
    "\\.(?=\\s|$|\\p{Lu}\\p{Ll})",
    // Cabeçalho que o CRM põe antes da lista de pendências, e o bloco de pesquisas colado no fim.
    "(?:[Aa]pós INPUT, )?[Ss]egue pendências[^:\\n]*:",
    "(?=C\\.A\\b|CADMUT|CIWEB|CAIXAAQUI|ASSESSORIAC)",
    // Numeração de lista: "1. ", "2) ", "3- ".
    "(?:^|\\s|(?<=\\p{L}))\\d{1,2}\\s?[-.)]\\s?(?=\\p{Lu})",
    "(?<=\\p{L}|\\s)[-–—]\\s+(?=\\p{Lu})",
  ].join("|"),
  "u"
);

/** Como cada documento da lista básica costuma ser citado. */
const CITADO_COMO: Record<string, RegExp> = {
  ficha_morar: /\bficha (da )?morar\b/,
  autorizacao_pesquisa: /autorizac/,
  identificacao: /\b(rg|cnh)\b|documento (de )?identifica/,
  estado_civil: /certid\w+ (de )?(estado civil|casamento|nascimento)/,
  residencia: /comprovante (de )?(residencia|endereco)/,
  renda: /comprovante (de )?renda|contracheque|holerite/,
  carteira: /\bctps\b|carteira (de )?trabalho/,
  fgts: /extratos? (de |do |atualizado (de |do )?)?fgts/,
};

/** A frase fala deste item do checklist? */
export function cita(frase: string, item: string): boolean {
  const basico = documentosBasicos().find((d) => d.texto === item);
  const apelidos = basico && CITADO_COMO[basico.id];
  // Item reescrito para outro documento deixa de valer pelos apelidos do original.
  if (apelidos?.test(normalize(item))) return apelidos.test(normalize(frase));
  return ` ${chave(frase)} `.includes(` ${chave(item)} `);
}

const SIGLAS = /\b(ir|irpf|fgts|ctps|darf|rg|cnh|cpf|cnpj|cca|cnd|itbi|mcmv|sbpe|decore)\b/g;
const LIMITE = 180;

function arrumarFrase(frase: string): string {
  let texto = frase
    .replace(/\([^()]*\b(ciente|corretora?)\b[^()]*\)/gi, "")
    // Número do item seguinte que sobrou no fim ("...no sistema.2", "...outubro)4").
    .replace(/(?<=[.)])\s?\d{1,2}\s*$/, "")
    .replace(/^[\s\-–—:.,*]+|[\s\-–—:.,*]+$/g, "")
    .replace(/^\d{1,2}\s?[-)]\s?/, "")
    .replace(/^(obs\b|pend[eê]ncias?\b)[^:]{0,40}:[\s-]*/i, "")
    .replace(/\s{2,}/g, " ");
  if (!/\p{Ll}/u.test(texto)) texto = texto.toLowerCase().replace(SIGLAS, (s) => s.toUpperCase());
  if (texto.length > LIMITE) texto = `${texto.slice(0, LIMITE).replace(/\s+\S*$/, "")}…`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export interface Exigencias {
  itens: string[];
  /** Itens do checklist que as frases já explicam: não precisam de tópico próprio. */
  cobertos: string[];
}

export function exigenciasDaObservacao(
  textos: string[],
  documentos: { pendentes: string[]; concluidos: string[] }
): Exigencias {
  const itens = new Map<string, string>();
  const cobertos = new Set<string>();
  for (const bruto of textos) {
    // Datas de registro ("27/11 - ...") não fazem parte do pedido.
    const texto = arrumar(bruto).replace(/(?<![\d/])\d{1,2}\/\d{1,2}(\/\d{2,4})?\/?\s*[-–—]?\s+(?=\p{L})/gu, ". ");
    for (const trecho of texto.split(SEPARADORES)) {
      // O separador tem grupos de captura: a divisão devolve também `undefined`.
      if (!trecho) continue;
      const comparar = normalize(trecho);
      const pede = PEDIDO.test(comparar);
      if (!(pede || PROBLEMA.test(comparar)) || INTERNO.test(comparar)) continue;
      const frase = arrumarFrase(semDadosPessoais(trecho));
      if (frase.split(" ").length < 2) continue;
      if (pede) {
        const feitos = documentos.concluidos.filter((d) => cita(frase, d));
        const faltando = documentos.pendentes.filter((d) => cita(frase, d));
        // Tudo que a frase pede já está marcado no checklist.
        if (feitos.length && !faltando.length) continue;
        faltando.forEach((d) => cobertos.add(d));
      }
      itens.set(chave(frase), frase);
    }
  }
  return { itens: [...itens.values()].slice(0, 8), cobertos: [...cobertos] };
}
