// Mensagem ao corretor e resumo da pasta pelo Google Gemini. Só roda no servidor e só quando
// GEMINI_API_KEY está configurada; qualquer falha devolve o texto das regras.
import { etapaDoCatalogo, rotuloDaEtapa } from "@/lib/etapas/catalogo";
import type { Regra } from "@/lib/etapas/regras";
import type { AlertaDeLote } from "@/lib/kanban/loteVolume";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { orientacaoProibida, primeiroNome, prometeVirada, retornoEspecifico, situacaoDaEntrada, variante } from "@/lib/kanban/iaCard";
import { checklistDoCard, type ChecklistDoCard } from "@/lib/kanban/checklist";
import { DOCUMENTOS_BASICOS } from "@/lib/kanban/documentos";
import { cadastroAnalisado, comRodape, semRodape } from "@/lib/etapas/mensagens";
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

// Vale para a mensagem ao corretor e para a orientação ao colaborador.
const QUEM_VIRA = `QUEM VIRA A ETAPA (regra crítica): no Portal de Repasse quem vira a etapa é o CORRETOR, não a equipe da Morar. É PROIBIDO dizer, ou orientar o colaborador a dizer ao corretor, que a equipe vai virar a etapa quando ele mandar os documentos. Única exceção: na conferência inicial (0.01 → 0.99), se o colaborador vir que o corretor já anexou todos os documentos obrigatórios e só esqueceu de virar, o colaborador vira e comunica o corretor.`;

// Como um gestor fala com a equipe.
const VOZ = `um gestor experiente falando direto com alguém da própria equipe: parágrafo único, corrido, de 3 a 4 linhas (no máximo 60 palavras), natural, amigável e específico. Sem lista, sem tópicos, sem título e sem copiar a regra: entenda o momento e diga, com as suas palavras, o que olhar, o que decidir e o que alinhar com o corretor. Varie a construção das frases. É PROIBIDO usar fórmulas como "Para destravar a pasta de", "Enviar ao corretor a mensagem abaixo" ou "anotar o retorno no card", e frases que serviriam para qualquer pasta. Exemplo de tom e fluidez (não copie as palavras): "Oi, Eliane! Dá uma olhada no cadastro do Rodrigo no Portal de Repasse e verifica se os documentos anexados (como o FICHACADASTRALRODRIGO.pdf) estão certinhos. Caso falte algum item do checklist, já solicita ao corretor e explica que, assim que a pasta estiver completa, ele precisa virar para a etapa de análise (0.99)."`;

// Um ponto de partida por card, para os textos não saírem todos iguais.
const ENFOQUES = [
  "comece pelo que há para conferir no Portal",
  "comece pelo que mudou ou chegou por último nesta pasta",
  "comece pelo que ainda trava o andamento",
  "comece por um convite direto à ação, em tom de parceria",
  "comece pelo corretor: o que alinhar com ele agora",
];

const INSTRUCAO = `Você é uma colaboradora do repasse da Morar Construtora escrevendo no WhatsApp para um corretor parceiro, em português do Brasil. A colaboradora vai ler, copiar e enviar o seu texto.

Tom: agradável e claro, porém objetivo e com postura de cobrança: é uma cobrança educada, que diz o que falta e o que precisa ser feito, sem rodeios e sem pedir desculpas. Frases curtas. Comece com um "Olá!" simples. Nada de "Prezado", "Espero que esteja bem", "Venho por meio desta" ou outras frases de robô. Quem lê é o próprio corretor: trate-o por "você", nunca por "o corretor" ("como você avisou", e não "o corretor avisou"). Refira-se ao cliente pelo nome, sem presumir o gênero.

REGRA NEGATIVA ABSOLUTA: a mensagem fala só do que FALTA. Nunca mencione o que já consta, foi enviado, anexado, recebido, inserido, preenchido ou alterado. São proibidas frases como "onde já consta...", "vimos que você anexou...", "recebemos o documento...", "considerando a alteração de dados cadastrais" e qualquer outra equivalente. Observação, motivo, anotação ou histórico que só registra algo já feito (ex.: "Incluso anexo: FICHACADASTRAL.pdf", "dados cadastrais alterados") é informação interna: serve apenas para você não cobrar o que já está lá, e não aparece na mensagem de forma nenhuma.

A mensagem tem três partes:
- "abertura": cordial, curta e direta, no máximo duas frases, situando o processo. Se há o que providenciar e "situacaoDaEntrada.tipo" é "entrada_nova", siga este modelo, com as suas palavras: "Olá! Identificamos o cadastro de [cliente] no Portal de Repasse e iniciamos a conferência dos documentos básicos." Não anuncie a lista (nada de "segue a lista" ou "ainda faltam"): o sistema escreve essa transição. Não fale em "lista básica", documentos complementares nem novas pendências: o sistema escreve o rodapé. Se há o que providenciar e não é entrada nova, vá direto ao motivo atual (o que precisa ser ajustado agora). Se não há, diga em que pé está a etapa (siga "regraDaEtapa" e "mensagemBase"). De "observacaoDaPlanilha", "motivoDaPlanilha" e "anotacoesInternas", traga só o que ainda está por fazer: pendência, problema a corrigir, prazo, data ou combinado (ex.: o cliente só consegue enviar na sexta). Nunca narre o histórico.
  Na etapa 0.01, só quando é entrada nova, é a conferência inicial do cadastro e dos documentos básicos para a entrada da pasta: diga isso na abertura. Se a identificação estiver pendente, o tópico dela pede um documento de identificação válido com foto, de preferência RG ou CNH.
- "topicos": só o que falta (curtos), um tópico curto por item. Quando "soOMotivoAtual" é false, inclua TODOS os itens de "documentos.pendentes", cada um com o seu "id". Quando é true, inclua SÓ o que a observação, o motivo ou as anotações atuais pedem (com o "id", se for item da lista); os demais pendentes ficam de fora. Dos "passos.pendentes", inclua só o que depende do corretor, reescrito como pedido a ele (também com o "id"); tarefas internas da equipe (conferir, registrar, acompanhar, encerrar) ficam de fora. Se a observação ou anotação detalha um item da lista (ex.: renda comprovada por extrato bancário), escreva o detalhe no texto desse item, sem criar outro; só uma pendência realmente nova entra sem "id". Na etapa 3.07, nunca diga só que há "um ajuste necessário": diga qual é, conforme a observação. "Virar a pasta" nunca é tópico: isso é o fechamento. Se não falta nada do corretor, devolva [].
- "fechamento": se há o que o corretor enviar ou regularizar, peça com firmeza e educação que anexe os itens no Portal de Repasse e vire a pasta para "proximaEtapa" (é ele quem vira). Quando "soOMotivoAtual" é true (a pasta é um retorno), feche só pedindo o envio do ajuste e a virada no Portal. Se não há, diga o próximo passo conforme a regra da etapa. Sem "proximaEtapa", não fale em virar a pasta. O fechamento sempre diz qual é a ação; nunca "consegue fazer isso?".

${QUEM_VIRA}

Regras obrigatórias:
1. Use somente os dados recebidos. Não suponha nem invente nada. Nunca diga que algo foi feito (por você, pela equipe ou pelo corretor: "ajustei", "enviamos", "já conferi") sem os dados dizerem isso: um pedido de ajuste não é um ajuste feito. Para o cliente, use o nome, sem "o cliente"/"a cliente".
2. Nunca peça nem cite o que está em "concluidos". Se a observação, o motivo, uma anotação ou o histórico mostrar que um documento de "documentos.pendentes" já foi anexado ou enviado, e nada pedir que seja refeito ou corrigido, não o coloque em "topicos": devolva o "id" dele em "jaAnexados". Um arquivo como "FICHACADASTRAL.pdf" é a Ficha da Morar. Em dúvida (arquivo de nome genérico, pedido de reenvio, documento de outra pessoa), ele continua pendente. Só diga que a conferência dos documentos está ok se "documentosConferidos" for true. Nunca afirme que a pasta está aprovada ou completa se os dados não dizem isso.
3. Nunca cole a observação ou a anotação como um bloco, nem escreva "Observação:". Incorpore o fato em uma frase natural.
4. As anotações são internas: aproveite só o fato que o corretor precisa saber. Não as cite, não mencione quem anotou, opiniões nem comentários sobre o corretor ou o cliente.
5. Só diga que houve conversa por telefone se "falouPorTelefone" for true.
6. "regraDaEtapa" é a Regra do Gestor e "mensagemBase" é o modelo/diretriz do que falar ao corretor, os dois escritos no Painel das Etapas: leia os dois por inteiro e siga o que pedem (conteúdo, ênfase e tom), na "orientacao" e na mensagem. Preserve os prazos, valores, taxas, ordem de assinatura e orientações de "mensagemBase" e "regraDaEtapa". Se "mensagemBase" começa com "Assunto:", mantenha essa linha no começo da abertura (é um e-mail).
7. Não cite empreendimento nem unidade: o cliente ainda não fechou a compra.
8. "situacaoDosDocumentos" manda mais que "mensagemBase": o pedido de documentos do modelo só vale se houver pendentes.
9. MOMENTO ATUAL (obrigatória): parta sempre de "regraDaEtapa" (a regra do gestor), mas adapte a "orientacao" e a mensagem ao que está acontecendo agora com o cliente, segundo "situacaoDaEntrada", "historico", "anotacoesInternas", "observacaoDaPlanilha" e "motivoDaPlanilha". Se "situacaoDaEntrada.tipo" for diferente de "entrada_nova" (a pasta voltou, avançou ou já está em andamento), NÃO repita o roteiro de primeira entrada (conferência inicial, apresentação do cadastro, lista genérica de boas-vindas), mesmo que "regraDaEtapa" ou "mensagemBase" o tragam: trate só o motivo atual do retorno ou da pendência. Havendo informações conflitantes, vale a mais recente. Se os dados não dizem o motivo do retorno, não invente um: peça à colaboradora, em "orientacao", que confira. A regra negativa absoluta continua valendo.

Quando "tempoParado" vem preenchido, a pasta passou da meta de dias nesta etapa: diga em "orientacao" e na "abertura" há quantos dias ela está parada e cobre agilidade.

Responda em JSON: {"abertura": string, "topicos": [{"id": string, "texto": string}], "fechamento": string, "orientacao": string[], "resumo": string[], "documentos": string[], "jaAnexados": string[]}
- "orientacao": a "Ação a seguir", lida só pelo colaborador da Morar e nunca pelo corretor. Aqui você NÃO é quem escreve ao corretor: é ${VOZ} Devolva o parágrafo como único item da lista. Comece cumprimentando pelo nome que vem no campo "colaborador" (ex.: se o campo é "Eliane", comece com "Oi, Eliane!"); se o campo vier vazio, comece só com "Oi!". Nunca escreva a palavra "colaborador" como se fosse um nome. Siga o "enfoque" recebido. Pense no momento real: cruze "regraDaEtapa" com "cliente" (use o primeiro nome), "situacaoDaEntrada", "historico", observação, motivo, anotações, "arquivosAnexados" (cite o nome do arquivo e peça para conferir, não para cobrar) e o que está pendente no checklist. Se a pasta voltou ou avançou, fale do que aconteceu. Se "soOMotivoAtual" é true e há pendentes, lembre de conferir também os itens ainda sem marcação. Se "podeVirarSeJaEstiverCompleta" é true, diga que, caso esteja tudo anexado e o corretor só tenha esquecido de avançar, o próprio colaborador pode virar para 0.99 e avisar; fora disso, nunca mande o colaborador virar. Esta regra de tom vale só para "orientacao"; "mensagem" ao corretor continua separada, só com a cobrança ou o alinhamento com ele.
- "resumo": em ordem cronológica, o que aconteceu com a pasta, uma frase por item.
- "documentos": só documentos ou exigências que a observação ou o motivo da planilha pedem deste cliente e que não estão em "documentos.pendentes" nem em "documentos.concluidos", com nome curto (ex.: "DARF", "Carta de Concessão"). Registro interno, anexo já enviado, resumo de valores e pergunta interna não são exigência. Cada um também aparece em "topicos", sem "id", usando esse mesmo nome. Vazio se não houver.`;

// Na importação a IA só prepara o trabalho do colaborador: a mensagem nasce no clique em "Gerar com IA".
const SO_PREPARO = `

PREPARO DO CARD (vale sobre o formato acima): a colaboradora ainda não conferiu o checklist. NÃO escreva mensagem ao corretor. Responda só com "orientacao", "resumo" e "documentos".`;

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
        .filter((frase) => !JA_CONSTA.test(normalize(frase)) && !prometeVirada(frase))
        .join(" ")
    )
    .join("\n")
    .trim();

// A transição para a lista é escrita aqui: se a IA também anunciar, a frase dela sai.
const ANUNCIO_DA_LISTA = /\bsegue(m)? (a lista|os itens|o item|abaixo|o que)|\bainda falta(m)?\b|\bitens pendentes\b|\bdocumentos pendentes\b/;

// O rodapé também é escrito pelo sistema (ver `comRodape`).
const RESSALVA_DA_IA = /\blista basica\b|\bdocumentos complementares\b|\bcadastro inicial\b|\bnovas pendencias\b/;

const semFrases = (texto: string, proibida: RegExp) =>
  texto
    .split("\n")
    .map((linha) => linha.split(/(?<=[.!?:])\s+(?=\p{Lu})/u).filter((frase) => !proibida.test(normalize(frase))).join(" "))
    .join("\n")
    .trim();

/** Junta as três partes. Item pendente ou novo que a IA tiver esquecido entra na lista. */
function montar(
  saida: { abertura?: unknown; topicos?: unknown; fechamento?: unknown },
  pendentes: { id: string; nome: string }[],
  novos: string[],
  cliente: string,
  anexados: Set<string>,
  entradaNova: boolean,
  soOMotivoAtual: boolean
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
  const esquecidos = soOMotivoAtual ? [] : pendentes.filter((p) => !citados.has(p.id) && !anexados.has(p.id)).map((p) => p.nome);
  const lista = [...unicos.map((t) => t.texto), ...esquecidos];
  lista.push(...novos.filter((n) => !lista.some((t) => chaveDe(t).includes(chaveDe(n)))));
  // "P…" é um passo da etapa; todo o resto é documento ou exigência.
  const documental = esquecidos.length > 0 || novos.length > 0 || unicos.some((t) => !t.id.startsWith("P"));
  let abertura = semFrases(semOQueJaConsta(parte(saida.abertura)), RESSALVA_DA_IA);
  if (lista.length) abertura = semFrases(abertura, ANUNCIO_DA_LISTA);
  const fechamento = semFrases(semOQueJaConsta(parte(saida.fechamento)), RESSALVA_DA_IA);
  if (!parte(saida.abertura) || !fechamento) throw new Error("Gemini sem mensagem");
  // Sobrou no máximo o cumprimento: entra a abertura padrão.
  if (abertura.length < 12) abertura = entradaNova ? `Olá! Conferimos o cadastro de ${cliente} no Portal de Repasse.` : `Olá! Sobre ${cliente}, segue o que precisamos agora.`;
  if (!lista.length) return [abertura, fechamento].join("\n\n");
  const transicao = !documental
    ? "Para avançarmos, precisamos do seguinte:"
    : lista.length === 1
      ? "Vimos que ainda falta um documento para avançarmos. Segue o item pendente:"
      : "Vimos que ainda faltam alguns documentos para avançarmos. Segue a lista dos itens pendentes:";
  return [abertura, `${transicao}\n${lista.map((t) => `• ${t}`).join("\n")}`, fechamento].join("\n\n");
}

/** O parágrafo da IA; fórmula pronta ou virada indevida é descartado, e a tela usa o texto local. */
function paragrafo(v: unknown): string {
  const texto = listaDeTextos(Array.isArray(v) ? v : [v], 4, 600).join(" ").replace(/\s+/g, " ").slice(0, 700).replace(/^(Oi|Olá), colaborador(a)?!/i, "$1!");
  return orientacaoProibida(texto) ? "" : texto;
}

/** null = a IA está ocupada (limite ou sobrecarga). Qualquer outra falha é lançada. */
async function chamarGemini(chave: string, instrucao: string, dados: unknown): Promise<Record<string, unknown> | null> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instrucao }] },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(dados) }] }],
      generationConfig: { temperature: 0.5, responseMimeType: "application/json" },
    }),
  });
  if (res.status === 429 || res.status === 503) {
    console.error(`[ia] Gemini ocupado (${res.status})`);
    return null;
  }
  if (!res.ok) throw new Error(`Gemini respondeu ${res.status}`);
  const json = await res.json();
  return JSON.parse(json.candidates?.[0]?.content?.parts?.[0]?.text ?? "") as Record<string, unknown>;
}

export async function gerarComIA(
  pasta: PastaOperacional,
  regra: Regra,
  falouPorTelefone: boolean,
  reserva: Omit<TextoDaPasta, "origem">,
  contexto: { checklist?: ChecklistDoCard; mensagemBase?: string; proximaEtapa?: string; responsavel?: string; somenteAcao?: boolean; tempoParado?: { diasUteisNaEtapa: number; meta: number } } = {}
): Promise<TextoDaPasta> {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) return { ...reserva, origem: "regras" };
  const checklist = contexto.checklist ?? checklistDoCard(pasta);
  const numerar = (letra: string, nomes: string[]) => nomes.map((nome, i) => ({ id: `${letra}${i + 1}`, nome }));
  const documentosPendentes = numerar("D", checklist.documentos.pendentes);
  const destino = contexto.proximaEtapa ?? regra.proximaEtapa;
  const proxima = destino && etapaDoCatalogo(destino) ? rotuloDaEtapa(destino) : destino;
  const livre = (v: string | undefined) => semDadosPessoais(v ?? "");
  const situacao = situacaoDaEntrada(pasta);
  // Pasta que voltou ou avançou, com motivo registrado: o resto do checklist não é cobrado de novo.
  const soOMotivoAtual = retornoEspecifico(pasta);
  const registros = [pasta.observacao, pasta.motivo, ...pasta.historicoImportacoes.map((h) => h.observacao), ...(pasta.notasOperacionais ?? []).map((n) => n.texto)];
  const arquivos = [...new Set(registros.flatMap((t) => (t ?? "").match(/[^\s:;,()]+\.(?:pdf|jpe?g|png|docx?)\b/gi) ?? []))];
  // Na 2.00 em diante os básicos vêm baixados pela fase: não são conferência feita pela equipe.
  const analisado = cadastroAnalisado(pasta.etapa);
  const conferidosPelaEquipe = checklist.documentos.concluidos.filter((t) => !analisado || !DOCUMENTOS_BASICOS.some((d) => d.texto === t));
  // Vai só o necessário para a mensagem: nada de renda, CPF ou telefone.
  const dados = {
    cliente: pasta.cliente,
    colaborador: primeiroNome(contexto.responsavel ?? ""),
    enfoque: ENFOQUES[variante(pasta.id || pasta.cliente, ENFOQUES.length)],
    arquivosAnexados: arquivos,
    podeVirarSeJaEstiverCompleta: pasta.etapa === "0.01" && regra.proximaEtapa === "0.99",
    etapaAtual: rotuloDaEtapa(pasta.etapa),
    proximaEtapa: proxima || null,
    seNaoContinuar: regra.seNaoContinuar || null,
    regraDaEtapa: regra.acao,
    situacaoDaEntrada: {
      tipo: situacao.tipo,
      etapaAnterior: situacao.etapaAnterior ? rotuloDaEtapa(situacao.etapaAnterior) : null,
      trajetoria: situacao.trajetoria.map(rotuloDaEtapa),
    },
    documentos: { pendentes: documentosPendentes, concluidos: checklist.documentos.concluidos },
    passos: { pendentes: numerar("P", checklist.passos.pendentes), concluidos: checklist.passos.concluidos },
    situacaoDosDocumentos: documentosPendentes.length
      ? "Há documentos pendentes."
      : conferidosPelaEquipe.length
        ? "Todos conferidos: não peça documentos que já estão em concluidos; diga que a conferência dos documentos está ok e oriente o próximo passo."
        : analisado
          ? "O cadastro básico já foi analisado e a observação não aponta documento pendente: não peça documentos e siga a regra da etapa."
          : "Esta etapa não tem lista de documentos.",
    documentosConferidos: !documentosPendentes.length && conferidosPelaEquipe.length > 0,
    observacaoDaPlanilha: livre(pasta.observacao),
    motivoDaPlanilha: livre(pasta.motivo),
    anotacoesInternas: (pasta.notasOperacionais ?? []).slice(-30).map((n) => ({ quando: dataHoraCurta(n.criadoEm), etapa: n.etapaCodigo, texto: livre(n.texto) })),
    falouPorTelefone,
    soOMotivoAtual,
    // Só quando o alerta de dias parados disparou: a cobrança é por agilidade.
    tempoParado: contexto.tempoParado ?? null,
    historico: pasta.historicoImportacoes.slice(-40).map((h) => ({ quando: dataHoraCurta(h.dataHora), etapa: rotuloDaEtapa(h.etapa), observacao: livre(h.observacao) })),
    mensagemBase: livre(semRodape(contexto.mensagemBase ?? reserva.mensagem)),
  };
  try {
    const saida = await chamarGemini(chave, contexto.somenteAcao ? INSTRUCAO + SO_PREPARO : INSTRUCAO, dados);
    if (!saida) return { ...reserva, origem: "regras", limite: true };
    const documentos = listaDeTextos(saida.documentos, 8, 80);
    // A IA só pode tirar um pendente da lista se o card registra algum anexo.
    const temAnexo = registros.some((t) => /anex/.test(normalize(t ?? "")));
    const marcados = temAnexo ? listaDeTextos(saida.jaAnexados, 20, 8) : [];
    // A IA não reconhece a ficha anexada todas as vezes: essa não depende dela.
    const fichaAnexada =
      registros.some((t) => /anexo\b[^\n]*ficha[ _-]?cadastral/.test(normalize(t ?? ""))) &&
      !/(apresentar|enviar|falta|ajustar|corrigir|atualizar|preencher|assinar)[^.]*\bficha/.test(normalize(`${pasta.motivo ?? ""}. ${pasta.observacao}`));
    const anexados = documentosPendentes.filter((d) => marcados.includes(d.id) || (fichaAnexada && d.nome.startsWith("Ficha da Morar")));
    const mensagem = contexto.somenteAcao
      ? ""
      : comRodape(aplicarLigacao(montar(saida, documentosPendentes, documentos, pasta.cliente, new Set(anexados.map((d) => d.id)), situacao.tipo === "entrada_nova", soOMotivoAtual), falouPorTelefone), pasta.etapa);
    const resumo = listaDeTextos(saida.resumo, 30, 400);
    const texto = paragrafo(saida.orientacao);
    const orientacao = texto ? [texto] : [];
    if (contexto.somenteAcao && !orientacao.length && !resumo.length && !documentos.length) throw new Error("Gemini sem preparo");
    return { mensagem, resumo: resumo.length ? resumo : reserva.resumo, origem: "ia", documentos, orientacao };
  } catch (erro) {
    console.error("[ia] usando as regras:", erro instanceof Error ? erro.message : erro);
    return { ...reserva, origem: "regras" };
  }
}

const INSTRUCAO_LOTE = `Você é uma colaboradora do repasse da Morar Construtora escrevendo no WhatsApp para o correspondente, em português do Brasil, para cobrar agilidade em um lote de pastas paradas na mesma etapa.
Siga "regraDaEtapa" (a Regra do Gestor) e aproveite de "modeloDoGestor" só o tom e as orientações que servem a um lote; não copie campos entre chaves.
Responda só com JSON: {"abertura": "...", "fechamento": "..."}.
- "abertura": 1 ou 2 frases começando por "Olá!", dizendo quantas pastas estão paradas e em qual etapa. Tom cordial, objetivo e de cobrança.
- "fechamento": 1 frase pedindo prioridade e um retorno.
A lista dos clientes entra sozinha entre os dois textos: não escreva nomes, lista nem tópicos. Não invente prazos, valores nem promessas, e não diga que a equipe vai virar a etapa.`;

/** Abertura e fechamento da mensagem do lote. Nenhum dado de cliente vai para a IA. */
export async function gerarTextoDoLote(alerta: AlertaDeLote): Promise<{ abertura: string; fechamento: string; origem: "ia" | "regras"; limite?: boolean }> {
  const reserva = { abertura: "", fechamento: "", origem: "regras" as const };
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) return reserva;
  try {
    const saida = await chamarGemini(chave, INSTRUCAO_LOTE, {
      etapa: rotuloDaEtapa(alerta.codigo),
      totalDePastas: alerta.pastas.length,
      diasUteisDaMaisAntiga: diasUteisEntre(alerta.pastas[0].etapaDesde, new Date()),
      regraDaEtapa: alerta.regra.acao,
      modeloDoGestor: Object.values(alerta.regra.mensagens ?? {})[0] ?? "",
    });
    if (!saida) return { ...reserva, limite: true };
    const frase = (v: unknown) => listaDeTextos([v], 1, 400).join(" ").replace(/\s+/g, " ").trim();
    const abertura = frase(saida.abertura);
    const fechamento = frase(saida.fechamento);
    if (!abertura || !fechamento || /[{}]/.test(abertura + fechamento) || prometeVirada(`${abertura} ${fechamento}`)) throw new Error("Gemini sem texto do lote");
    return { abertura, fechamento, origem: "ia" };
  } catch (erro) {
    console.error("[ia] lote pelas regras:", erro instanceof Error ? erro.message : erro);
    return reserva;
  }
}
