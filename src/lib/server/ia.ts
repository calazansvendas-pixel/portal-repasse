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

REGRA NEGATIVA ABSOLUTA: a mensagem fala só do que FALTA. Nunca mencione o que já consta, foi enviado, anexado, recebido, inserido, preenchido ou alterado. São proibidas frases como "onde já consta...", "vimos que você anexou...", "recebemos o documento...", "considerando a alteração de dados cadastrais" e qualquer outra equivalente. Observação, motivo, anotação ou histórico que só registra algo já feito (ex.: "Incluso anexo: FICHACADASTRAL.pdf", "dados cadastrais alterados") é informação interna: serve apenas para você não cobrar o que já está lá, e não aparece na mensagem de forma nenhuma.

A mensagem tem três partes:
- "abertura": curta e direta, no máximo duas frases. Se há o que providenciar, confirme que o cadastro do cliente foi conferido no Portal de Repasse e diga que segue o que ainda precisa ser providenciado. Se não há, diga em que pé está a etapa (siga "regraDaEtapa" e "mensagemBase"). De "observacaoDaPlanilha", "motivoDaPlanilha" e "anotacoesInternas", traga só o que ainda está por fazer: pendência, problema a corrigir, prazo, data ou combinado (ex.: o cliente só consegue enviar na sexta). Nunca narre o histórico.
  Na etapa 0.01, é a conferência inicial do cadastro e dos documentos básicos para a entrada da pasta: diga isso na abertura. Se a identificação estiver pendente, o tópico dela pede um documento de identificação válido com foto, de preferência RG ou CNH.
- "topicos": só o que falta (curtos), um tópico curto por item. Inclua TODOS os itens de "documentos.pendentes", cada um com o seu "id". Dos "passos.pendentes", inclua só o que depende do corretor, reescrito como pedido a ele (também com o "id"); tarefas internas da equipe (conferir, registrar, acompanhar, encerrar) ficam de fora. Se a observação ou anotação detalha um item da lista (ex.: renda comprovada por extrato bancário), escreva o detalhe no texto desse item, sem criar outro; só uma pendência realmente nova entra sem "id". Na etapa 3.07, nunca diga só que há "um ajuste necessário": diga qual é, conforme a observação. "Virar a pasta" nunca é tópico: isso é o fechamento. Se não falta nada do corretor, devolva [].
- "fechamento": se há o que o corretor enviar ou regularizar, pergunte se ele consegue fazer isso para darmos andamento e virar a pasta para "proximaEtapa". Se não há, diga o próximo passo conforme a regra da etapa. Sem "proximaEtapa", não fale em virar a pasta. O fechamento sempre diz qual é a ação; nunca "consegue fazer isso?".

Regras obrigatórias:
1. Use somente os dados recebidos. Não suponha nem invente nada. Nunca diga que algo foi feito (por você, pela equipe ou pelo corretor: "ajustei", "enviamos", "já conferi") sem os dados dizerem isso: um pedido de ajuste não é um ajuste feito. Para o cliente, use o nome, sem "o cliente"/"a cliente".
2. Nunca peça nem cite o que está em "concluidos". Se a observação, o motivo, uma anotação ou o histórico mostrar que um documento de "documentos.pendentes" já foi anexado ou enviado, e nada pedir que seja refeito ou corrigido, não o coloque em "topicos": devolva o "id" dele em "jaAnexados". Um arquivo como "FICHACADASTRAL.pdf" é a Ficha da Morar. Em dúvida (arquivo de nome genérico, pedido de reenvio, documento de outra pessoa), ele continua pendente. Só diga que a conferência dos documentos está ok se "documentosConferidos" for true. Nunca afirme que a pasta está aprovada ou completa se os dados não dizem isso.
3. Nunca cole a observação ou a anotação como um bloco, nem escreva "Observação:". Incorpore o fato em uma frase natural.
4. As anotações são internas: aproveite só o fato que o corretor precisa saber. Não as cite, não mencione quem anotou, opiniões nem comentários sobre o corretor ou o cliente.
5. Só diga que houve conversa por telefone se "falouPorTelefone" for true.
6. Preserve os prazos, valores, taxas, ordem de assinatura e orientações de "mensagemBase" e "regraDaEtapa". Se "mensagemBase" começa com "Assunto:", mantenha essa linha no começo da abertura (é um e-mail).
7. Não cite empreendimento nem unidade: o cliente ainda não fechou a compra.
8. "situacaoDosDocumentos" manda mais que "mensagemBase": o pedido de documentos do modelo só vale se houver pendentes.

Responda em JSON: {"abertura": string, "topicos": [{"id": string, "texto": string}], "fechamento": string, "orientacao": string[], "resumo": string[], "documentos": string[], "jaAnexados": string[]}
- "orientacao": de 1 a 4 frases curtas para a colaboradora (não para o corretor): o que conferir ou executar neste card agora, conforme "regraDaEtapa" e a observação. Sem repetir a lista de documentos.
- "resumo": em ordem cronológica, o que aconteceu com a pasta, uma frase por item.
- "documentos": só documentos ou exigências que a observação ou o motivo da planilha pedem deste cliente e que não estão em "documentos.pendentes" nem em "documentos.concluidos", com nome curto (ex.: "DARF", "Carta de Concessão"). Registro interno, anexo já enviado, resumo de valores e pergunta interna não são exigência. Cada um também aparece em "topicos", sem "id", usando esse mesmo nome. Vazio se não houver.`;

const listaDeTextos = (v: unknown, maximo: number, tamanho: number) =>
  (Array.isArray(v) ? v : [])
    .filter((x): x is string => typeof x === "string" && !!x.trim())
    .map((x) => x.trim().slice(0, tamanho))
    .slice(0, maximo);

// Rede de segurança da regra negativa: frase que conta o que já foi feito não vai para o corretor.
const JA_CONSTA =
  /\bja (consta\w*|esta\w* (anexad|inserid|no portal|no sistema)|anexou|anexaram|enviou|enviaram|recebemos|temos)\b|\b(voce|voces) (ja )?(anexou|anexaram|enviou|enviaram|inseriu|incluiu)\b|\brecebemos\b|\b(foi|foram) (ja )?(anexad|enviad|recebid|entregue|incluid|inserid)|\bconsta\w* (o |os |a |as )?anex|\balteracao (de |dos )?dados cadastrais\b/;

const semOQueJaConsta = (texto: string) =>
  texto
    .split("\n")
    .map((linha) =>
      linha
        .split(/(?<=[.!?])\s+/)
        .filter((frase) => !JA_CONSTA.test(normalize(frase)))
        .join(" ")
    )
    .join("\n")
    .trim();

/** Junta as três partes. Item pendente ou novo que a IA tiver esquecido entra na lista. */
function montar(
  saida: { abertura?: unknown; topicos?: unknown; fechamento?: unknown },
  pendentes: { id: string; nome: string }[],
  novos: string[],
  cliente: string,
  anexados: Set<string>
): string {
  const parte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const topicos = (Array.isArray(saida.topicos) ? saida.topicos : [])
    .map((t: { id?: unknown; texto?: unknown }) => ({ id: parte(t?.id), texto: parte(t?.texto).replace(/^[•\-*]\s*/, "") }))
    // Virar a pasta é o fechamento, não um item pendente.
    .filter((t) => t.texto && !/^virar a pasta/i.test(t.texto) && !anexados.has(t.id));
  const citados = new Set(topicos.map((t) => t.id));
  const chaveDe = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, " ").trim();
  // Item sem "id" que só repete o detalhe de outro tópico não vira linha nova.
  const unicos = topicos.filter((t) => t.id || !topicos.some((o) => o !== t && o.id && chaveDe(o.texto).includes(chaveDe(t.texto))));
  const lista = [...unicos.map((t) => t.texto), ...pendentes.filter((p) => !citados.has(p.id) && !anexados.has(p.id)).map((p) => p.nome)];
  lista.push(...novos.filter((n) => !lista.some((t) => chaveDe(t).includes(chaveDe(n)))));
  let abertura = semOQueJaConsta(parte(saida.abertura));
  const fechamento = semOQueJaConsta(parte(saida.fechamento));
  if (!parte(saida.abertura) || !fechamento) throw new Error("Gemini sem mensagem");
  // Sobrou no máximo o cumprimento: entra a abertura padrão.
  if (abertura.length < 12) abertura = `Olá! Conferimos o cadastro de ${cliente} no Portal de Repasse.`;
  return [abertura, lista.map((t) => `• ${t}`).join("\n"), fechamento].filter(Boolean).join("\n\n");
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
    // A IA só pode tirar um pendente da lista se o card registra algum anexo.
    const registros = [pasta.observacao, pasta.motivo, ...pasta.historicoImportacoes.map((h) => h.observacao), ...(pasta.notasOperacionais ?? []).map((n) => n.texto)];
    const temAnexo = registros.some((t) => /anex/.test(normalize(t ?? "")));
    const marcados = temAnexo ? listaDeTextos(saida.jaAnexados, 20, 8) : [];
    // A IA não reconhece a ficha anexada todas as vezes: essa não depende dela.
    const fichaAnexada =
      registros.some((t) => /anexo\b[^\n]*ficha[ _-]?cadastral/.test(normalize(t ?? ""))) &&
      !/(apresentar|enviar|falta|ajustar|corrigir|atualizar|preencher|assinar)[^.]*\bficha/.test(normalize(`${pasta.motivo ?? ""}. ${pasta.observacao}`));
    const anexados = documentosPendentes.filter((d) => marcados.includes(d.id) || (fichaAnexada && d.nome.startsWith("Ficha da Morar")));
    const mensagem = aplicarLigacao(montar(saida, documentosPendentes, documentos, pasta.cliente, new Set(anexados.map((d) => d.id))), falouPorTelefone);
    const resumo = listaDeTextos(saida.resumo, 30, 400);
    const conferir = anexados.length
      ? [`Fora da mensagem por constar como anexado: ${anexados.map((d) => d.nome).join("; ")}. Confira no Portal e marque no checklist.`]
      : [];
    return { mensagem, resumo: resumo.length ? resumo : reserva.resumo, origem: "ia", documentos, orientacao: [...conferir, ...listaDeTextos(saida.orientacao, 4, 240)].slice(0, 4) };
  } catch (erro) {
    console.error("[ia] usando as regras:", erro instanceof Error ? erro.message : erro);
    return { ...reserva, origem: "regras" };
  }
}
