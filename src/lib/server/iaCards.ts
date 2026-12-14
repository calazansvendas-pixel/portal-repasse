// A IA aplicada ao card: gera, grava no card e processa em lotes o que a importação marcou.
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { comRodape, preencherPasta } from "@/lib/etapas/mensagens";
import { checklistDoCard } from "@/lib/kanban/checklist";
import { chave, documentosDaPasta, idDoExtra, type ItemEspecifico } from "@/lib/kanban/documentos";
import { emEspera } from "@/lib/kanban/espera";
import { datasDosFeriados, FERIADOS_PADRAO } from "@/lib/kanban/feriados";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { COLECAO_ALERTAS, mensagemDoLote, temCardIndividual, type AlertaDeLote } from "@/lib/kanban/loteVolume";
import { lerFeriados } from "@/lib/server/feriados";
import { cita } from "@/lib/kanban/exigencias";
import { FORMATO_DA_ACAO, TENTATIVAS_IA, decidirIA, hashConteudo, modoAutomatico, type IaMeta } from "@/lib/kanban/iaCard";
import { COLECAO_PASTAS, alertaDeDias, distribuir, estadoDaMensagem, mensagemDaPasta, resumoDaLinhaDoTempo, type PastaOperacional } from "@/lib/kanban/pastas";
import { DOC_PARAMETROS, lerParametros } from "@/lib/parametros";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { carregarDocumentosBasicos } from "@/lib/server/documentosBasicos";
import { gerarComIA, gerarTextoDoLote, type TextoDaPasta } from "@/lib/server/ia";

/** Chamadas simultâneas à IA. */
const EM_PARALELO = 3;
const RESERVA_MS = 90_000;

export async function carregarContexto(db: Firestore) {
  const [regras, empreendimentos, parametros, feriados] = await Promise.all([
    listarRegras(db),
    listarEmpreendimentos(db),
    db.collection("configuracoes").doc(DOC_PARAMETROS).get(),
    lerFeriados(db).catch(() => FERIADOS_PADRAO),
    // Deixa em vigor a lista básica que o checklist e a mensagem vão usar.
    carregarDocumentosBasicos(db),
  ]);
  return { regras, empreendimentos, parametros: lerParametros(parametros.data()), feriados };
}

type Contexto = Awaited<ReturnType<typeof carregarContexto>>;

export interface Geracao extends TextoDaPasta {
  /** true = nada mudou desde a última vez; a IA não foi chamada. */
  reutilizada?: boolean;
  meta?: IaMeta;
  /** Itens do checklist só deste card, já com os novos. */
  itens?: ItemEspecifico[];
}

export interface OpcoesDeGeracao {
  modo?: string;
  falouPorTelefone?: boolean;
  /** O checklist como está na tela. */
  tela?: Parameters<typeof checklistDoCard>[1];
  forcar?: boolean;
  importId?: string;
  /** Preparo da importação: "Ação a seguir", resumo e itens, sem mensagem ao corretor. */
  somenteAcao?: boolean;
}

/** O que a IA apontou e o checklist do card ainda não tem. */
function itensNovos(pasta: PastaOperacional, nomes: string[], agora: string, importId?: string): ItemEspecifico[] {
  const atuais = documentosDaPasta(pasta).map((d) => d.texto);
  const novos: ItemEspecifico[] = [];
  for (const texto of nomes) {
    if (novos.length >= 8 || !chave(texto)) continue;
    const existentes = [...atuais, ...novos.map((n) => n.texto)];
    if (existentes.some((e) => chave(e) === chave(texto) || cita(texto, e))) continue;
    novos.push({ id: idDoExtra(texto), texto, criadoEm: agora, autorNome: "IA", origem: "ia", ...(importId ? { importId } : {}) });
  }
  return novos;
}

export async function gerarParaCard(
  db: Firestore,
  pasta: PastaOperacional,
  contexto: Contexto,
  opcoes: OpcoesDeGeracao = {},
  gerar: typeof gerarComIA = gerarComIA,
  agora = new Date().toISOString()
): Promise<Geracao> {
  const { regra, praca, responsavel } = distribuir(pasta, contexto.regras, contexto.empreendimentos);
  const meta = alertaDeDias(pasta, regra);
  const tempoParado = meta
    ? { diasUteisNaEtapa: diasUteisEntre(pasta.etapaDesde, new Date(agora), datasDosFeriados(contexto.feriados ?? [], praca)), meta }
    : undefined;
  const modo = opcoes.modo ?? modoAutomatico(pasta);
  const falouPorTelefone = opcoes.falouPorTelefone === true;
  const checklist = checklistDoCard(pasta, opcoes.tela);
  const hash = hashConteudo(pasta);
  const estadoCom = (novos: string[]) =>
    estadoDaMensagem(pasta, regra, {
      documentos: [...checklist.documentos.pendentes, ...novos],
      passos: checklist.passos.pendentes,
      modo,
      falouPorTelefone,
    });

  const somenteAcao = opcoes.somenteAcao === true;
  if (!somenteAcao && !opcoes.forcar && pasta.mensagemSugeridaIA && pasta.iaMeta?.hash === hash && pasta.iaMeta.formato === FORMATO_DA_ACAO && pasta.iaMeta.estado === estadoCom([])) {
    return {
      mensagem: comRodape(preencherPasta(pasta.mensagemSugeridaIA, pasta), pasta.etapa),
      resumo: pasta.iaMeta.resumo,
      orientacao: pasta.orientacaoIA ?? [],
      origem: "ia",
      reutilizada: true,
      meta: pasta.iaMeta,
      itens: pasta.documentosEspecificos ?? [],
    };
  }

  const base = { modo, falouPorTelefone, parametros: contexto.parametros };
  const reserva = {
    mensagem: mensagemDaPasta(regra, pasta, { ...base, documentos: checklist.documentos }),
    resumo: resumoDaLinhaDoTempo(pasta.historicoImportacoes),
  };
  const texto = await gerar(pasta, regra, falouPorTelefone, reserva, {
    checklist,
    responsavel,
    somenteAcao,
    tempoParado,
    // Na 3.07 com ajuste, a pasta volta para a própria 3.07, não segue adiante.
    ...(pasta.etapa === "3.07" && modo === "ajuste" ? { proximaEtapa: "3.07" } : {}),
    // Para a IA, o modelo vai sem as listas: ela recebe o checklist e a observação à parte.
    mensagemBase: mensagemDaPasta(regra, pasta, { ...base, documentos: { pendentes: [], concluidos: [] }, exigencias: false }),
  });
  if (texto.origem !== "ia") return texto;

  const novos = itensNovos(pasta, texto.documentos ?? [], agora, opcoes.importId);
  const iaMeta: IaMeta = { hash, estado: estadoCom(novos.map((n) => n.texto)), modo, falouPorTelefone, geradaEm: agora, resumo: texto.resumo, formato: FORMATO_DA_ACAO };
  await db
    .collection(COLECAO_PASTAS)
    .doc(pasta.id)
    .update({
      // Mensagem de um conteúdo anterior não fica no card.
      mensagemSugeridaIA: somenteAcao ? FieldValue.delete() : texto.mensagem,
      orientacaoIA: texto.orientacao ?? [],
      iaMeta,
      iaPendente: FieldValue.delete(),
      iaFalhou: FieldValue.delete(),
      // Só acrescenta: o que já existe (e está marcado) não muda.
      ...(novos.length ? { documentosEspecificos: FieldValue.arrayUnion(...novos) } : {}),
    });
  return { ...texto, mensagem: somenteAcao ? "" : texto.mensagem, meta: iaMeta, itens: [...(pasta.documentosEspecificos ?? []), ...novos] };
}

export interface ResultadoDaFila {
  preparadas: number;
  /** Ficaram pendentes e podem ser pedidas de novo. */
  repetir: string[];
  /** A IA está ocupada (limite ou sobrecarga): esperar antes de continuar. */
  limite: boolean;
}

/** Prepara os cards marcados pela importação, sem mensagem. Falha nunca derruba o lote: o card fica com o texto local. */
export async function processarFila(
  db: Firestore,
  ids: string[],
  gerar: typeof gerarComIA = gerarComIA,
  agora = () => new Date()
): Promise<ResultadoDaFila> {
  const resultado: ResultadoDaFila = { preparadas: 0, repetir: [], limite: false };
  const contexto = await carregarContexto(db);
  const fila = [...new Set(ids)];

  async function uma(id: string) {
    const ref = db.collection(COLECAO_PASTAS).doc(id);
    const pasta = await db.runTransaction(async (t) => {
      const snap = await t.get(ref);
      if (!snap.exists) return null;
      const atual = { ...(snap.data() as PastaOperacional), id };
      const pedido = atual.iaPendente;
      if (!pedido || (pedido.reservadoAte && pedido.reservadoAte > agora().toISOString())) return null;
      // Entre a importação e agora a pasta pode ter saído da fila ativa, ou já ter sido gerada à mão.
      // Pasta que ainda não tem card avulso: nada a preparar.
      const { regra, praca } = distribuir(atual, contexto.regras, contexto.empreendimentos);
      if (!temCardIndividual(atual, regra, praca, contexto.feriados, agora()) || decidirIA(atual, atual, emEspera(atual, agora())) !== "processar") {
        t.update(ref, { iaPendente: FieldValue.delete() });
        return null;
      }
      t.update(ref, { "iaPendente.reservadoAte": new Date(agora().getTime() + RESERVA_MS).toISOString() });
      return atual;
    });
    if (!pasta) return;
    const pedido = pasta.iaPendente!;
    let texto: Geracao;
    try {
      texto = await gerarParaCard(db, pasta, contexto, { importId: pedido.importId, somenteAcao: true }, gerar, agora().toISOString());
    } catch (erro) {
      console.error(`[ia] pasta ${id}:`, erro instanceof Error ? erro.message : erro);
      texto = { mensagem: "", resumo: [], origem: "regras" };
    }
    if (texto.origem === "ia") {
      resultado.preparadas++;
      return;
    }
    // IA ocupada não conta como tentativa: o card não tem culpa.
    const tentativas = pedido.tentativas + (texto.limite ? 0 : 1);
    if (texto.limite) resultado.limite = true;
    if (tentativas >= TENTATIVAS_IA) {
      await ref.update({ iaPendente: FieldValue.delete(), iaFalhou: pedido.hash });
    } else {
      resultado.repetir.push(id);
      await ref.update({ iaPendente: { hash: pedido.hash, importId: pedido.importId, tentativas } });
    }
  }

  while (fila.length && !resultado.limite) await Promise.all(fila.splice(0, EM_PARALELO).map(uma));
  resultado.repetir.push(...fila);
  return resultado;
}

export interface GeracaoDoLote {
  mensagem: string;
  origem: "ia" | "regras";
  hash: string;
  limite?: boolean;
}

/** Só a pedido: a mensagem consolidada do lote, gravada no estado do card resumo. */
export async function gerarParaLote(db: Firestore, alerta: AlertaDeLote, gerar: typeof gerarTextoDoLote = gerarTextoDoLote, agora = new Date()): Promise<GeracaoDoLote> {
  const feriados = datasDosFeriados(await lerFeriados(db), alerta.praca);
  const texto = await gerar(alerta);
  const mensagem = mensagemDoLote(alerta, agora, feriados, texto.abertura, texto.fechamento);
  if (texto.origem !== "ia") return { mensagem, origem: "regras", hash: alerta.hash, ...(texto.limite ? { limite: true } : {}) };
  await db.collection(COLECAO_ALERTAS).doc(alerta.id).set({ mensagem, mensagemHash: alerta.hash, encerradoEm: "" }, { merge: true });
  return { mensagem, origem: "ia", hash: alerta.hash };
}
