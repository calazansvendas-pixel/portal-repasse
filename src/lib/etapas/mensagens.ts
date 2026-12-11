// Sugestões de fala ao corretor, uma por etapa. São só para copiar e colar: nada é enviado pelo
// sistema. Placeholders: {cliente} {empreendimento} {unidade} {observacao} {financiamento} e, vindos
// dos Parâmetros Comerciais, {taxaMCMV} {taxaSBPE}.
//
// Regras ao editar estes textos:
//  - Nunca dizer que houve ligação: a frase só entra quando o colaborador marca que falou.
//  - Nunca afirmar "aprovado" ou "completo" se a etapa não diz isso.
//  - A financeira parceira se escreve "Direto".
//  - Boletos (5.05 e 5.06) vão por E-MAIL ao corretor, nunca por WhatsApp.

/** "padrao" em todas as etapas, menos a 3.07, que tem os dois modos. */
export type Mensagens = Record<string, string>;

export const MODOS_307 = [
  { id: "lancamento", nome: "Lançamento identificado" },
  { id: "ajuste", nome: "Ajuste necessário" },
];

export const modosDaEtapa = (codigo: string) => (codigo === "3.07" ? MODOS_307 : [{ id: "padrao", nome: "Mensagem" }]);

const SOBRE = "o cliente {cliente} ({empreendimento}, unidade {unidade})";
const ORDEM_ASSINATURA = "Ordem de assinatura:\n1º Corretor (ao receber o contrato, confira tudo antes de assinar)\n2º Fiador (se houver)\n3º 1º Proponente\n4º 2º Proponente";
const OBS = "\n\nObservação:\n{observacao}";

const TEXTOS: Record<string, string> = {
  "0.01": `Olá! Estamos conferindo a pasta d${SOBRE}. Consegue anexar no Portal de Repasse os documentos que ainda faltam?${OBS}`,
  "0.04": `Olá! Sobre ${SOBRE}: há um apontamento cadastral que precisa ser verificado para a análise seguir. Consegue alinhar com o cliente e nos dar um retorno?${OBS}`,
  "0.07": `Olá! Sobre ${SOBRE}: há documentação pendente no Portal de Repasse. Consegue enviar os itens?${OBS}`,
  "0.15": `Olá! A pasta d${SOBRE} foi arquivada, mantendo o registro do crédito aprovado. Se o cliente quiser retomar, é só nos chamar.`,
  "0.80": `Olá! Sobre ${SOBRE}: a pasta está em tratamento comercial. Consegue me atualizar sobre a negociação para definirmos o próximo passo?${OBS}`,
  "0.99": `Olá! Passando para atualizar sobre ${SOBRE}: a pasta está na fila de análise. Assim que houver posição, avisamos.`,
  "1.17": `Olá! Sobre ${SOBRE}: a documentação ainda está incompleta no Portal de Repasse. Consegue enviar o que falta?${OBS}`,
  "2.05": `Olá! O crédito d${SOBRE} consta como aprovado ({financiamento}). Vamos alinhar a unidade desejada e o lançamento da proposta no VIMOB?`,
  "2.051": `Olá! Sobre ${SOBRE}: a proposta está em ajuste comercial. Consegue confirmar o combinado?${OBS}`,
  "2.07": `Olá! Sobre ${SOBRE}: estamos tratando na agência o cancelamento da avaliação vigente para seguir com uma nova avaliação.`,
  "2.08": `Olá! Sobre ${SOBRE}: solicitamos à agência a autorização para alteração cadastral antes da reavaliação.`,
  "2.09": `Olá! Sobre ${SOBRE}: o crédito não foi aprovado nesta análise. Vamos verificar juntos se há caminho para uma reanálise?${OBS}`,
  "3.10": `Olá! O crédito MCMV d${SOBRE} consta como aprovado. Precisamos combinar o fluxo de pagamento no VIMOB. Consegue nos retornar?`,
  "3.11": `Olá! O crédito SBPE d${SOBRE} consta como aprovado. Precisamos combinar o fluxo de pagamento no VIMOB. Consegue nos retornar?`,
  "3.90": `Olá! O fluxo d${SOBRE} consta como aprovado. Agora estamos na conferência de documentos e pesquisas para a emissão do contrato.`,
  "3.99": `Olá! A venda d${SOBRE} foi cancelada no sistema. Se houver chance de retomada, estamos à disposição.`,
  "4.03": `Olá! O crédito d${SOBRE} consta como aprovado pela financeira Direto. Precisamos combinar o fluxo de pagamento. Consegue nos retornar?`,
  "5.03": `Olá! O contrato d${SOBRE} está em emissão. Seguem para assinatura: Contrato + Checklist + Aditivo do ITBI.\n\n${ORDEM_ASSINATURA}\n\nTaxas de assinatura na Caixa: MCMV {taxaMCMV} | SBPE {taxaSBPE}.`,
  "5.04": `Olá! Sobre ${SOBRE}: a emissão do contrato depende de documentos pendentes. Consegue enviar?${OBS}`,
  "5.05": `Assunto: Boleto do sinal — {cliente} (unidade {unidade})\n\nOlá! Segue neste e-mail o boleto do sinal d${SOBRE}. Por favor, encaminhe este e-mail completo ao cliente, com a carta de boas-vindas.\n\nContrato + Checklist + Aditivo do ITBI.\n${ORDEM_ASSINATURA}`,
  "5.06": `Assunto: Pagamento do sinal — {cliente} (unidade {unidade})\n\nOlá! Ainda não identificamos o pagamento do sinal d${SOBRE}. Segue o boleto novamente: encaminhe este e-mail completo ao cliente, com a carta de boas-vindas, e nos envie o comprovante.`,
  "5.07": `Olá! O contrato d${SOBRE} foi emitido sem sinal. Vamos acompanhar as assinaturas: Contrato + Checklist + Aditivo do ITBI.\n\n${ORDEM_ASSINATURA}`,
  "5.17": `Olá! Estamos fazendo a conferência geral pós-sinal e das assinaturas d${SOBRE}. Se algo precisar de ajuste, avisamos.`,
  "9.01": `Olá! Sobre ${SOBRE}: há pendências finais para concluir a pasta. Consegue resolver?${OBS}`,
  "9.09": `Olá! A pasta d${SOBRE} chegou à etapa final no sistema. Obrigado pela parceria!`,
};

export function mensagensSugeridas(codigo: string): Mensagens {
  if (codigo === "3.07") {
    return {
      lancamento: `Olá! Identificamos o lançamento da proposta d${SOBRE}. Ela segue para análise interna e retornamos em breve.`,
      ajuste: `Olá! Na análise do lançamento d${SOBRE}, precisamos de um ajuste. Consegue ajustar?${OBS}`,
    };
  }
  return { padrao: TEXTOS[codigo] ?? "" };
}
