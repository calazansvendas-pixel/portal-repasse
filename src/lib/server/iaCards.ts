// A IA aplicada ao card: gera, grava no card e processa em lotes o que a importação marcou.
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { checklistDoCard } from "@/lib/kanban/checklist";
import { chave, documentosDaPasta, idDoExtra, type ItemEspecifico } from "@/lib/kanban/documentos";
import { emEspera } from "@/lib/kanban/espera";
import { cita } from "@/lib/kanban/exigencias";
import { TENTATIVAS_IA, decidirIA, estadoDoPrompt, hashConteudo, modoAutomatico, situacaoDaEntrada, type IaMeta } from "@/lib/kanban/iaCard";
import { COLECAO_PASTAS, distribuir, mensagemDaPasta, resumoDaLinhaDoTempo, type PastaOperacional } from "@/lib/kanban/pastas";
import { DOC_PARAMETROS, lerParametros } from "@/lib/parametros";
import { registrarEventos, type Autor } from "@/lib/server/auditoria";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { gerarComIA, type TextoDaPasta } from "@/lib/server/ia";

/** Chamadas simultâneas à IA. */
const EM_PARALELO = 3;
const RESERVA_MS = 90_000;

export async function carregarContexto(db: Firestore) {
  const [regras, empreendimentos, parametros] = await Promise.all([
    listarRegras(db),
    listarEmpreendimentos(db),
    db.collection("configuracoes").doc(DOC_PARAMETROS).get(),
  ]);
  return { regras, empreendimentos, parametros: lerParametros(parametros.data()) };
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
  const { regra } = distribuir(pasta, contexto.regras, contexto.empreendimentos);
  const modo = opcoes.modo ?? modoAutomatico(pasta);
  const falouPorTelefone = opcoes.falouPorTelefone === true;
  const checklist = checklistDoCard(pasta, opcoes.tela);
  const hash = hashConteudo(pasta);
  const estadoCom = (novos: string[]) =>
    estadoDoPrompt({
      documentos: [...checklist.documentos.pendentes, ...novos],
      passos: checklist.passos.pendentes,
      notas: (pasta.notasOperacionais ?? []).map((n) => n.id),
      observacao: pasta.observacao,
      motivo: pasta.motivo,
      modo,
      falouPorTelefone,
      regra: regra.id === regra.codigo ? regra.acao : `${regra.id}|${regra.acao}`,
      trajetoria: situacaoDaEntrada(pasta).trajetoria,
    });

  if (!opcoes.forcar && pasta.mensagemSugeridaIA && pasta.iaMeta?.hash === hash && pasta.iaMeta.estado === estadoCom([])) {
    return {
      mensagem: pasta.mensagemSugeridaIA,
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
    // Na 3.07 com ajuste, a pasta volta para a própria 3.07, não segue adiante.
    ...(pasta.etapa === "3.07" && modo === "ajuste" ? { proximaEtapa: "3.07" } : {}),
    // Para a IA, o modelo vai sem as listas: ela recebe o checklist e a observação à parte.
    mensagemBase: mensagemDaPasta(regra, pasta, { ...base, documentos: { pendentes: [], concluidos: [] }, exigencias: false }),
  });
  if (texto.origem !== "ia") return texto;

  const novos = itensNovos(pasta, texto.documentos ?? [], agora, opcoes.importId);
  const meta: IaMeta = { hash, estado: estadoCom(novos.map((n) => n.texto)), modo, falouPorTelefone, geradaEm: agora, resumo: texto.resumo };
  await db
    .collection(COLECAO_PASTAS)
    .doc(pasta.id)
    .update({
      mensagemSugeridaIA: texto.mensagem,
      orientacaoIA: texto.orientacao ?? [],
      iaMeta: meta,
      iaPendente: FieldValue.delete(),
      iaFalhou: FieldValue.delete(),
      // Só acrescenta: o que já existe (e está marcado) não muda.
      ...(novos.length ? { documentosEspecificos: FieldValue.arrayUnion(...novos) } : {}),
    });
  return { ...texto, meta, itens: [...(pasta.documentosEspecificos ?? []), ...novos] };
}

export interface ResultadoDaFila {
  preparadas: number;
  /** Ficaram pendentes e podem ser pedidas de novo. */
  repetir: string[];
  /** A IA está ocupada (limite ou sobrecarga): esperar antes de continuar. */
  limite: boolean;
}

/** Processa os cards marcados pela importação. Falha nunca derruba o lote: o card fica com as regras. */
export async function processarFila(
  db: Firestore,
  ids: string[],
  autor: Autor,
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
      if (decidirIA(atual, atual, emEspera(atual, agora())) !== "processar") {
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
      texto = await gerarParaCard(db, pasta, contexto, { importId: pedido.importId }, gerar, agora().toISOString());
    } catch (erro) {
      console.error(`[ia] pasta ${id}:`, erro instanceof Error ? erro.message : erro);
      texto = { mensagem: "", resumo: [], origem: "regras" };
    }
    if (texto.origem === "ia") {
      resultado.preparadas++;
      await registrarEventos(db, autor, [{ tipo: "MENSAGEM_GERADA", pasta, detalhes: { origem: "ia", automatico: true, modo: texto.meta!.modo } }]);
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
