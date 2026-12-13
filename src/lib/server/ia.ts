// Mensagem ao corretor e resumo da pasta pelo Google Gemini. Só roda no servidor e só quando
// GEMINI_API_KEY está configurada; qualquer falha devolve o texto das regras.
import { etapaDoCatalogo, rotuloDaEtapa } from "@/lib/etapas/catalogo";
import type { Regra } from "@/lib/etapas/regras";
import { checklistDoCard, type ChecklistDoCard } from "@/lib/kanban/checklist";
import { dataHoraCurta, type PastaOperacional } from "@/lib/kanban/pastas";
import { aplicarLigacao } from "@/lib/services/taskRouter";
import { normalize, semDadosPessoais } from "@/lib/utils/texto";

export const iaConfigurada = () => !!process.env.GEMINI_API_KEY;

export interface TextoDaPasta {
  mensagem: string;
  resumo: string[];
  origem: "ia" | "regras";
  /** Documentos e exigências pedidos só desta pasta, apontados pela IA. */
  documentos?: string[];
  /** O que a colaboradora precisa conferir ou fazer neste card. */
  orientacao?: string[];
  /** A IA recusou por excesso de chamadas ou sobrecarga: vale tentar depois. */
  limite?: boolean;
}

const MODELO = "gemini-3.5-flash-lite";

const INSTRUCAO = `Você é uma colaboradora do repasse da Morar Construtora escrevendo no WhatsApp para um corretor parceiro, em português do Brasil. A colaboradora vai ler, copiar e enviar o seu texto.

Tom: cordial, direto, parceiro e consultivo. Frases curtas. Comece com um "Olá!" simples. Nada de "Prezado", "Espero que esteja bem", "Venho por meio desta" ou outras frases de robô. Quem lê é o próprio corretor: trate-o por "você", nunca por "o corretor" ("como você avisou", e não "o corretor avisou"). Refira-se ao cliente pelo nome, sem presumir o gênero.

A mensagem tem três partes:
- "abertura": contextualiza, com as suas palavras, o que foi feito ou está em andamento nesta etapa para a pasta do cliente (siga "regraDaEtapa" e "mensagemBase") e traz o que for relevante de "observacaoDaPlanilha", "motivoDaPlanilha" e "anotacoesInternas". Prazo, data ou combinado informado ali (ex.: o cliente só consegue enviar na sexta) é relevante: mencione.
- "topicos": o que falta, um tópico curto por item. Inclua TODOS os itens de "documentos.pendentes", cada um com o seu "id". Dos "passos.pendentes", inclua só o que depende do corretor, reescrito como pedido a ele (também com o "id"); tarefas internas da equipe (conferir, registrar, acompanhar, encerrar) ficam de fora. Se a observação ou anotação detalha um item da lista (ex.: renda comprovada por extrato bancário), escreva o detalhe no texto desse item, sem criar outro; só uma pendência realmente nova entra sem "id". Na etapa 3.07, nunca diga só que há "um ajuste necessário": diga qual é, conforme a observação. "Virar a pasta" nunca é tópico: isso é o fechamento. Se não falta nada do corretor, devolva [].
- "fechamento": se há o que o corretor enviar ou regularizar, pergunte se ele consegue fazer isso para darmos andamento e virar a pasta para "proximaEtapa". Se não há, diga o próximo passo conforme a regra da etapa. Sem "proximaEtapa", não fale em virar a pasta. O fechamento sempre diz qual é a ação; nunca "consegue fazer isso?".

Regras obrigatórias:
1. Use somente os dados recebidos. Não suponha nem invente nada. Nunca diga que algo foi feito (por você, pela equipe ou pelo corretor: "ajustei", "enviamos", "já conferi") sem os dados dizerem isso: um pedido de ajuste não é um ajuste feito. Para o cliente, use o nome, sem "o cliente"/"a cliente".
2. Nunca peça o que está em "concluidos". Só diga que a conferência dos documentos está ok se "documentosConferidos" for true. Nunca afirme que a pasta está aprovada ou completa se os dados não dizem isso.
3. Nunca cole a observação ou a anotação como um bloco, nem escreva "Observação:". Incorpore o fato em uma frase natural.
4. As anotações são internas: aproveite só o fato que o corretor precisa saber. Não as cite, não mencione quem anotou, opiniões nem comentários sobre o corretor ou o cliente.
5. Só diga que houve conversa por telefone se "falouPorTelefone" for true.
6. Preserve os prazos, valores, taxas, ordem de assinatura e orientações de "mensagemBase" e "regraDaEtapa". Se "mensagemBase" começa com "Assunto:", mantenha essa linha no começo da abertura (é um e-mail).
7. Não cite empreendimento nem unidade: o cliente ainda não fechou a compra.
8. "situacaoDosDocumentos" manda mais que "mensagemBase": o pedido de documentos do modelo só vale se houver pendentes.

Responda em JSON: {"abertura": string, "topicos": [{"id": string, "texto": string}], "fechamento": string, "orientacao": string[], "resumo": string[], "documentos": string[]}
- "orientacao": de 1 a 4 frases curtas para a colaboradora (não para o corretor): o que conferir ou executar neste card agora, conforme "regraDaEtapa" e a observação. Sem repetir a lista de documentos.
- "resumo": em ordem cronológica, o que aconteceu com a pasta, uma frase por item.
- "documentos": só documentos ou exigências que a observação ou o motivo da planilha pedem deste cliente e que não estão em "documentos.pendentes" nem em "documentos.concluidos", com nome curto (ex.: "DARF", "Carta de Concessão"). Registro interno, anexo já enviado, resumo de valores e pergunta interna não são exigência. Cada um também aparece em "topicos", sem "id", usando esse mesmo nome. Vazio se não houver.`;

const listaDeTextos = (v: unknown, maximo: number, tamanho: number) =>
  (Array.isArray(v) ? v : [])
    .filter((x): x is string => typeof x === "string" && !!x.trim())
    .map((x) => x.trim().slice(0, tamanho))
    .slice(0, maximo);

/** Junta as três partes. Item pendente ou novo que a IA tiver esquecido entra na lista. */
function montar(saida: { abertura?: unknown; topicos?: unknown; fechamento?: unknown }, pendentes: { id: string; nome: string }[], novos: string[]): string {
  const parte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const topicos = (Array.isArray(saida.topicos) ? saida.topicos : [])
    .map((t: { id?: unknown; texto?: unknown }) => ({ id: parte(t?.id), texto: parte(t?.texto).replace(/^[•\-*]\s*/, "") }))
    // Virar a pasta é o fechamento, não um item pendente.
    .filter((t) => t.texto && !/^virar a pasta/i.test(t.texto));
  const citados = new Set(topicos.map((t) => t.id));
  const chaveDe = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, " ").trim();
  // Item sem "id" que só repete o detalhe de outro tópico não vira linha nova.
  const unicos = topicos.filter((t) => t.id || !topicos.some((o) => o !== t && o.id && chaveDe(o.texto).includes(chaveDe(t.texto))));
  const lista = [...unicos.map((t) => t.texto), ...pendentes.filter((p) => !citados.has(p.id)).map((p) => p.nome)];
  lista.push(...novos.filter((n) => !lista.some((t) => chaveDe(t).includes(chaveDe(n)))));
  if (!parte(saida.abertura) || !parte(saida.fechamento)) throw new Error("Gemini sem mensagem");
  return [parte(saida.abertura), lista.map((t) => `• ${t}`).join("\n"), parte(saida.fechamento)].filter(Boolean).join("\n\n");
}

export async function gerarComIA(
  pasta: PastaOperacional,
  regra: Regra,
  falouPorTelefone: boolean,
  reserva: Omit<TextoDaPasta, "origem">,
  contexto: { checklist?: ChecklistDoCard; mensagemBase?: string; proximaEtapa?: string } = {}
): Promise<TextoDaPasta> {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) return { ...reserva, origem: "regras" };
  const checklist = contexto.checklist ?? checklistDoCard(pasta);
  const numerar = (letra: string, nomes: string[]) => nomes.map((nome, i) => ({ id: `${letra}${i + 1}`, nome }));
  const documentosPendentes = numerar("D", checklist.documentos.pendentes);
  const destino = contexto.proximaEtapa ?? regra.proximaEtapa;
  const proxima = destino && etapaDoCatalogo(destino) ? rotuloDaEtapa(destino) : destino;
  const livre = (v: string | undefined) => semDadosPessoais(v ?? "");
  // Vai só o necessário para a mensagem: nada de renda, CPF ou telefone.
  const dados = {
    cliente: pasta.cliente,
    etapaAtual: rotuloDaEtapa(pasta.etapa),
    proximaEtapa: proxima || null,
    seNaoContinuar: regra.seNaoContinuar || null,
    regraDaEtapa: regra.acao,
    documentos: { pendentes: documentosPendentes, concluidos: checklist.documentos.concluidos },
    passos: { pendentes: numerar("P", checklist.passos.pendentes), concluidos: checklist.passos.concluidos },
    situacaoDosDocumentos: documentosPendentes.length
      ? "Há documentos pendentes."
      : checklist.documentos.concluidos.length
        ? "Todos conferidos: não peça documentos que já estão em concluidos; diga que a conferência dos documentos está ok e oriente o próximo passo."
        : "Esta etapa não tem lista de documentos.",
    documentosConferidos: !documentosPendentes.length && checklist.documentos.concluidos.length > 0,
    observacaoDaPlanilha: livre(pasta.observacao),
    motivoDaPlanilha: livre(pasta.motivo),
    anotacoesInternas: (pasta.notasOperacionais ?? []).slice(-10).map((n) => ({ quando: dataHoraCurta(n.criadoEm), etapa: n.etapaCodigo, texto: livre(n.texto) })),
    falouPorTelefone,
    historico: pasta.historicoImportacoes.slice(-20).map((h) => ({ quando: dataHoraCurta(h.dataHora), etapa: rotuloDaEtapa(h.etapa), observacao: livre(h.observacao) })),
    mensagemBase: livre(contexto.mensagemBase ?? reserva.mensagem),
  };
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: INSTRUCAO }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(dados) }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
      }),
    });
    if (res.status === 429 || res.status === 503) {
      console.error(`[ia] Gemini ocupado (${res.status}): usando as regras`);
      return { ...reserva, origem: "regras", limite: true };
    }
    if (!res.ok) throw new Error(`Gemini respondeu ${res.status}`);
    const json = await res.json();
    const saida = JSON.parse(json.candidates?.[0]?.content?.parts?.[0]?.text ?? "") as Record<string, unknown>;
    const documentos = listaDeTextos(saida.documentos, 8, 80);
    const mensagem = aplicarLigacao(montar(saida, documentosPendentes, documentos), falouPorTelefone);
    const resumo = listaDeTextos(saida.resumo, 30, 400);
    return { mensagem, resumo: resumo.length ? resumo : reserva.resumo, origem: "ia", documentos, orientacao: listaDeTextos(saida.orientacao, 4, 240) };
  } catch (erro) {
    console.error("[ia] usando as regras:", erro instanceof Error ? erro.message : erro);
    return { ...reserva, origem: "regras" };
  }
}
