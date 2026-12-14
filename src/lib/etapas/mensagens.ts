// Sugestões de fala ao corretor, uma por etapa. São só para copiar e colar: nada é enviado pelo
// sistema. A observação da planilha não é colada na mensagem; no card, os documentos pendentes entram
// em tópicos (ver `mensagemDaPasta`). Placeholders: {cliente} {empreendimento} {unidade} {observacao} {financiamento} {imobiliaria} e, vindos
// dos Parâmetros Comerciais, {taxaMCMV} {taxaSBPE}.
//
// Regras ao editar estes textos:
//  - Nunca dizer que houve ligação: a frase só entra quando o colaborador marca que falou.
//  - Nunca afirmar "aprovado" ou "completo" se a etapa não diz isso.
//  - A financeira parceira se escreve "Direto".
//  - Boletos (5.05 e 5.06) vão por E-MAIL ao corretor, nunca por WhatsApp.

import { etapaDoCatalogo, rotuloDaEtapa } from "./catalogo";

/** Os campos da pasta que um modelo pode citar. `produto` é o empreendimento, como no roteador. */
export interface DadosDaPasta {
  cliente?: string | null;
  unidade?: string | null;
  empreendimento?: string | null;
  produto?: string | null;
  imobiliaria?: string | null;
  /** "Corretor" ou "Corretor · Imobiliária", como a importação grava. */
  corretor?: string | null;
}

/** Nome todo em maiúsculas ou minúsculas vira "Cordeiro Imóveis"; o já escrito com as duas fica como está. */
function legivel(nome: string): string {
  if (/\p{Lu}/u.test(nome) && /\p{Ll}/u.test(nome)) return nome;
  return nome
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .map((p, i) => {
      if (i > 0 && /^(de|da|do|das|dos|e)$/.test(p)) return p;
      // Sigla sem vogal ("MGF", "RJ") continua em maiúsculas.
      return /[aeiouáéíóúâêôãõ]/.test(p) ? p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1) : p.toLocaleUpperCase("pt-BR");
    })
    .join(" ");
}

/** A imobiliária da pasta; sem a coluna própria, o que a planilha trouxe como corretor. */
export function nomeDaImobiliaria(p: DadosDaPasta): string {
  const nome = p.imobiliaria?.trim() || p.corretor?.split("·").pop()?.trim() || "";
  return nome ? legivel(nome.replace(/\s+/g, " ")) : "parceiro";
}

/** {imobiliaria}, {imobiliária} e {corretor} saem sempre com o nome de quem atende a pasta. */
export const CHAVE_IMOBILIARIA = /\{\s*(?:imobili[aá]ria|corretor)\s*\}/giu;

/** Para textos já prontos (mensagem salva ou escrita pela IA): nenhuma chave sai crua na tela. */
export function preencherPasta(texto: string, p: DadosDaPasta): string {
  const valores: Record<string, string> = {
    cliente: p.cliente?.trim() || "cliente",
    unidade: p.unidade?.trim() || "não informada",
    empreendimento: (p.empreendimento ?? p.produto)?.trim() || "empreendimento não informado",
  };
  return texto
    .normalize("NFC")
    .replace(CHAVE_IMOBILIARIA, () => nomeDaImobiliaria(p))
    .replace(/\{\s*(cliente|unidade|empreendimento)\s*\}/giu, (_, campo: string) => valores[campo.toLowerCase()])
    // Chave que a pasta não sabe preencher sai do texto, junto com o espaço antes dela.
    .replace(/[ \t]*\{\s*\p{L}[\p{L}\p{N}_]*\s*\}/gu, "");
}

/** "padrao" em todas as etapas, menos a 3.07, que tem os dois modos. */
export type Mensagens = Record<string, string>;

export const MODOS_307 = [
  { id: "lancamento", nome: "Lançamento identificado" },
  { id: "ajuste", nome: "Ajuste necessário" },
];

export const modosDaEtapa = (codigo: string) => (codigo === "3.07" ? MODOS_307 : [{ id: "padrao", nome: "Mensagem" }]);

const SOBRE = "o cliente {cliente} ({empreendimento}, unidade {unidade})";
const ORDEM_ASSINATURA = "Ordem de assinatura:\n1º Corretor (ao receber o contrato, confira tudo antes de assinar)\n2º Fiador (se houver)\n3º 1º Proponente\n4º 2º Proponente";

const TEXTOS: Record<string, string> = {
  "0.01": `Olá! Conferimos o cadastro d${SOBRE} no Portal de Repasse. Consegue anexá-los e, com tudo no portal, virar a pasta para 0.99?`,
  "0.04": `Olá! Sobre ${SOBRE}: há um apontamento / CONRES a regularizar. Consegue alinhar com o cliente, nos enviar o comprovante de baixa e virar a pasta para reanálise?`,
  "0.07": `Olá! Sobre ${SOBRE}: há documentação pendente no Portal de Repasse. Consegue enviá-los e virar a pasta para 0.99?`,
  "0.15": `Olá! A pasta d${SOBRE} foi arquivada, mantendo o registro do crédito aprovado. Se o cliente quiser retomar, é só nos chamar.`,
  "0.80": `Olá! Sobre ${SOBRE}: a pasta está em tratamento comercial. Consegue me posicionar hoje e virar a pasta para a etapa correta?`,
  "0.99": `Olá! Passando para atualizar sobre ${SOBRE}: a pasta está em análise inicial. Assim que houver posição, avisamos.`,
  "1.17": `Olá! Sobre ${SOBRE}: ainda faltam itens na documentação. Consegue enviá-los e virar a pasta para 0.99?`,
  "2.04": `Olá! Sobre ${SOBRE}: o crédito está em análise na agência da Caixa e estamos acompanhando com o correspondente / gerente. Se a agência pedir algum complemento, consegue nos enviar com agilidade?`,
  "2.05": `Olá! O crédito d${SOBRE} consta como aprovado ({financiamento}). Vamos alinhar o fluxo de pagamento para você virar a pasta para 3.07?`,
  "2.051": `Olá! Sobre ${SOBRE}: enviamos a sugestão de fluxo / ajuste da proposta. Consegue nos dar um retorno e virar a pasta para 3.07?`,
  "2.07": `Olá! Sobre ${SOBRE}: estamos acompanhando na agência Caixa o cancelamento da avaliação válida para seguir com a reavaliação. Avisamos assim que houver retorno.`,
  "2.08": `Olá! Sobre ${SOBRE}: a autorização para alteração cadastral está em processamento na agência Caixa. Avisamos assim que houver retorno.`,
  "2.09": `Olá! Sobre ${SOBRE}: o crédito não foi aprovado nesta análise. Vamos avaliar composição de renda ou outra alternativa de fluxo?`,
  "3.10": `Olá! O crédito MCMV d${SOBRE} consta como aprovado. Vamos alinhar o fluxo, o fiador e as pendências para você virar a pasta para 3.07?`,
  "3.11": `Olá! O crédito SBPE d${SOBRE} consta como aprovado. Vamos alinhar o fluxo e as pendências para você virar a pasta para 3.07?`,
  "3.90": `Olá! Sobre ${SOBRE}: o fluxo consta como aprovado e a pasta está na análise de documentos e pesquisas.`,
  "3.99": `Olá! A venda d${SOBRE} consta como cancelada no sistema.`,
  "4.03": `Olá! O crédito d${SOBRE} consta como aprovado pela financeira Direto. Vamos conferir a simulação do fluxo para você virar a pasta para 3.07?`,
  "5.03": `Olá! O contrato d${SOBRE} está em emissão. A conferência de Contrato + Checklist + Aditivo do ITBI é obrigatória antes de assinar.\n\n${ORDEM_ASSINATURA}\n\nTaxas de assinatura na Caixa: MCMV {taxaMCMV} | SBPE {taxaSBPE}.`,
  "5.04": `Olá! Sobre ${SOBRE}: a emissão do contrato depende de documentos pendentes. Consegue enviá-los e virar a pasta para 5.03?`,
  "5.05": `Assunto: Boleto do sinal — {cliente} (unidade {unidade})\n\nOlá! O boleto do sinal d${SOBRE} vai neste e-mail, junto com a carta de boas-vindas. Por favor, encaminhe o e-mail completo ao cliente — nunca o boleto solto.`,
  "5.06": `Assunto: Pagamento do sinal — {cliente} (unidade {unidade})\n\nOlá! Confirmando o envio do e-mail completo (boleto + carta de boas-vindas) d${SOBRE}. Consegue acompanhar o pagamento antes do vencimento e anexar o comprovante no portal?`,
  "5.07": `Olá! O contrato d${SOBRE} foi emitido sem sinal. Vamos acompanhar a conferência e as assinaturas do Contrato + Checklist + Aditivo do ITBI.\n\n${ORDEM_ASSINATURA}`,
  "5.17": `Olá! Sobre ${SOBRE}: com o sinal pago e as assinaturas, estamos fazendo a conferência geral pela Morar. Se algo precisar de ajuste, avisamos.`,
  "9.01": `Olá! Parabéns pela venda d${SOBRE}! Para concluir a pasta, ainda há averbações / pendências. Consegue nos ajudar a regularizar?`,
  "9.09": `Olá! A pasta d${SOBRE} foi concluída, sem pendências. Obrigado pela parceria!`,
};

/** Arquivada, cancelada ou concluída: não há ação da equipe nem cobrança. */
export const ETAPAS_ENCERRADAS = ["0.15", "3.99", "9.09"];

/** A partir da 2.00 o correspondente bancário já analisou o cadastro básico. */
export const cadastroAnalisado = (etapa: string) => Number(etapa) >= 2;

export const RODAPE_CADASTRO_INICIAL =
  "*Importante: esta é a lista básica para o cadastro inicial, então outros documentos complementares poderão ser solicitados ao longo da análise.";
export const RODAPE_ANDAMENTO = "*Importante: novas pendências poderão ser identificadas no decorrer do processo.";

const RODAPES = /\n*\*?Importante: (?:esta é a lista básica|novas pendências poderão)[^\n]*/g;

export const semRodape = (mensagem: string) => mensagem.replace(RODAPES, "").trim();

/** O asterisco do fim da mensagem ao corretor, conforme a fase. Etapa encerrada não leva. */
export function comRodape(mensagem: string, etapa: string): string {
  const corpo = semRodape(mensagem);
  if (!corpo || ETAPAS_ENCERRADAS.includes(etapa)) return corpo;
  return `${corpo}\n\n${cadastroAnalisado(etapa) ? RODAPE_ANDAMENTO : RODAPE_CADASTRO_INICIAL}`;
}

/** No lugar da sugestão que pede documentos, quando todos os do checklist já estão marcados. */
export const MENSAGENS_CONFERIDAS: Record<string, string> = Object.fromEntries(
  ["0.01", "0.07", "1.17", "5.04"].map((codigo) => [
    codigo,
    `Olá! A conferência dos documentos d${SOBRE} está ok. Consegue virar a pasta para ${codigo === "5.04" ? "5.03" : "0.99"} para darmos andamento?`,
  ])
);

export function mensagensSugeridas(codigo: string): Mensagens {
  if (codigo === "3.07") {
    return {
      lancamento: `Olá! Identificamos o lançamento da proposta d${SOBRE}. Ela segue para análise interna e retornamos em breve.`,
      ajuste: `Olá! Na análise do lançamento d${SOBRE}, identificamos um ajuste necessário. Consegue alinhar com a gente, ajustar e virar a pasta para 3.07?`,
    };
  }
  if (TEXTOS[codigo]) return { padrao: TEXTOS[codigo] };
  // Etapa criada pela importação: texto neutro, que não promete nada.
  return { padrao: etapaDoCatalogo(codigo) ? `Olá! Sobre ${SOBRE}: a pasta está na etapa ${rotuloDaEtapa(codigo)}. Consegue conferir as pendências com a gente e alinhar os próximos passos?` : "" };
}
