// Ações das colaboradoras sobre a pasta: notas e "Aguardando". Só estes pontos (e o retorno na
// importação) escrevem esses campos.
import { randomUUID } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { datasDosFeriados } from "@/lib/kanban/feriados";
import { emEspera, esperaVencida, prazoDeEspera, type MotivoRetorno, type NotaOperacional } from "@/lib/kanban/espera";
import { COLECAO_PASTAS, distribuir, type PastaOperacional } from "@/lib/kanban/pastas";
import { concluida, type Conclusao } from "@/lib/kanban/situacao";
import { lerFeriados } from "@/lib/server/feriados";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { pracaDaPasta } from "@/lib/services/taskRouter";
import { etapaDoCatalogo } from "@/lib/etapas/catalogo";
import { nomeDaImobiliaria } from "@/lib/etapas/mensagens";
import type { MensagemEnviada } from "@/lib/types";
import { registrarEventos, type Autor, type EventoPendente } from "@/lib/server/auditoria";
import { COLECAO_ENVIOS, resumoDe } from "@/lib/server/mensagensEnviadas";

/** Autor dos retornos que ninguém pediu. */
export const SISTEMA: Autor = { uid: "sistema", nome: "Sistema" };

/** Campos gravados quando a pasta volta para a fila ativa. */
export const camposDeRetorno = (motivo: MotivoRetorno, agora: string) => ({
  statusOperacional: "ATIVO" as const,
  aguardandoDesde: FieldValue.delete(),
  aguardandoPrazoEm: FieldValue.delete(),
  aguardandoMotivo: FieldValue.delete(),
  aguardandoPorUid: FieldValue.delete(),
  aguardandoPorNome: FieldValue.delete(),
  conclusao: FieldValue.delete(),
  retornoEm: agora,
  retornoMotivo: motivo,
});

export const eventoDeRetorno = (pasta: PastaOperacional, motivo: MotivoRetorno, extra: Record<string, string | null> = {}): EventoPendente => ({
  tipo: "RETORNO_FILA_ATIVA",
  pasta,
  detalhes: { motivo, aguardandoDesde: pasta.aguardandoDesde ?? null, prazoEm: pasta.aguardandoPrazoEm ?? null, ...extra },
});

/** false = pasta não existe. A nota só é acrescentada: não há como editar nem apagar. */
export async function adicionarNota(db: Firestore, id: string, texto: string, autor: Autor, agora = new Date().toISOString()): Promise<boolean> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return null;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    const nota: NotaOperacional = { id: randomUUID(), texto, autorUid: autor.uid, autorNome: autor.nome ?? "", etapaCodigo: pasta.etapa, criadoEm: agora };
    t.update(ref, { notasOperacionais: FieldValue.arrayUnion(nota) });
    return { pasta, nota };
  });
  if (!feito) return false;
  // O texto fica só na pasta: o log guarda a referência.
  await registrarEventos(db, autor, [{ tipo: "NOTA_ADICIONADA", pasta: feito.pasta, detalhes: { notaId: feito.nota.id } }]);
  return true;
}

export async function colocarEmAguardando(
  db: Firestore,
  id: string,
  motivo: string,
  autor: Autor,
  agora = new Date().toISOString()
): Promise<"ok" | "nao_existe" | "ja_aguardando"> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  // listarRegras põe no catálogo as etapas novas, para o prazo delas valer.
  const [feriados, empreendimentos, regras] = await Promise.all([lerFeriados(db), listarEmpreendimentos(db), listarRegras(db)]);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return "nao_existe" as const;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    if (emEspera(pasta, new Date(agora))) return "ja_aguardando" as const;
    const praca = pracaDaPasta(pasta.empreendimento, pasta.praca, empreendimentos);
    const { dias, prazoEm } = prazoDeEspera(pasta.etapa, agora, datasDosFeriados(feriados, praca), distribuir(pasta, regras, empreendimentos).regra);
    t.update(ref, {
      statusOperacional: "AGUARDANDO",
      aguardandoDesde: agora,
      aguardandoPrazoEm: prazoEm,
      aguardandoMotivo: motivo,
      aguardandoPorUid: autor.uid,
      aguardandoPorNome: autor.nome ?? "",
      conclusao: FieldValue.delete(),
      retornoEm: FieldValue.delete(),
      retornoMotivo: FieldValue.delete(),
    });
    return { pasta, dias, prazoEm };
  });
  if (typeof feito === "string") return feito;
  await registrarEventos(db, autor, [{ tipo: "STATUS_AGUARDANDO", pasta: feito.pasta, detalhes: { prazoEm: feito.prazoEm, slaDias: feito.dias, motivo } }]);
  return "ok";
}

/** Marca a ação como feita: a pasta sai da fila até a planilha trazer novidade ou alguém reabrir. */
export async function concluirAcao(db: Firestore, id: string, resumo: string, autor: Autor, agora = new Date().toISOString()): Promise<"ok" | "nao_existe" | "ja_concluida"> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return "nao_existe" as const;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    if (concluida(pasta)) return "ja_concluida" as const;
    const conclusao: Conclusao = {
      em: agora,
      porUid: autor.uid,
      porNome: autor.nome ?? "",
      etapaCodigo: pasta.etapa,
      etapaDesde: pasta.etapaDesde,
      resumo,
      mensagem: pasta.ultimaMensagem?.etapaDesde === pasta.etapaDesde ? pasta.ultimaMensagem.texto : "",
    };
    t.update(ref, {
      conclusao,
      statusOperacional: "ATIVO",
      aguardandoDesde: FieldValue.delete(),
      aguardandoPrazoEm: FieldValue.delete(),
      aguardandoMotivo: FieldValue.delete(),
      aguardandoPorUid: FieldValue.delete(),
      aguardandoPorNome: FieldValue.delete(),
      retornoEm: FieldValue.delete(),
      retornoMotivo: FieldValue.delete(),
    });
    return { pasta };
  });
  if (typeof feito === "string") return feito;
  await registrarEventos(db, autor, [{ tipo: "ACAO_CONCLUIDA", pasta: feito.pasta, detalhes: { resumo } }]);
  return "ok";
}

/** false = a pasta não está concluída. */
export async function reabrirAcao(db: Firestore, id: string, autor: Autor, agora = new Date().toISOString()): Promise<boolean> {
  const pasta = await retornar(db, id, concluida, "MANUAL", agora);
  if (pasta) await registrarEventos(db, autor, [{ tipo: "ACAO_REABERTA", pasta, detalhes: { concluidaEm: pasta.conclusao?.em ?? null } }]);
  return !!pasta;
}

/** Guarda o texto copiado, para o histórico do card mostrar o que foi enviado. */
export async function guardarMensagemCopiada(db: Firestore, pasta: PastaOperacional, texto: string, autor: Autor, agora = new Date().toISOString()) {
  if (!texto) return;
  await db
    .collection(COLECAO_PASTAS)
    .doc(pasta.id)
    .update({ ultimaMensagem: { texto, porNome: autor.nome ?? "", em: agora, etapaCodigo: pasta.etapa, etapaDesde: pasta.etapaDesde } });
}

/**
 * "Mensagem Enviada": acrescenta o texto ao histórico da pasta e ao log de auditoria. Também vira a
 * última mensagem do card, que a conclusão da ação guarda. null = pasta não existe.
 */
export async function registrarMensagemEnviada(db: Firestore, id: string, texto: string, autor: Autor, agora = new Date().toISOString()): Promise<MensagemEnviada | null> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  // listarRegras põe no catálogo as etapas novas, para o nome delas sair certo.
  await listarRegras(db);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return null;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    const envio: MensagemEnviada = {
      id: randomUUID(),
      texto,
      enviadoPorUid: autor.uid,
      enviadoPorNome: autor.nome ?? "",
      enviadoEm: agora,
      etapa: { codigo: pasta.etapa, nome: etapaDoCatalogo(pasta.etapa)?.nome ?? "" },
      imobiliaria: nomeDaImobiliaria(pasta),
      cliente: pasta.cliente,
    };
    t.set(ref.collection(COLECAO_ENVIOS).doc(envio.id), envio);
    t.update(ref, {
      totalMensagensEnviadas: FieldValue.increment(1),
      ultimaMensagemEnviada: resumoDe(envio),
      ultimaMensagem: { texto, porNome: envio.enviadoPorNome, em: agora, etapaCodigo: pasta.etapa, etapaDesde: pasta.etapaDesde },
    });
    return { pasta, envio };
  });
  if (!feito) return null;
  const { envio } = feito;
  await registrarEventos(db, autor, [
    {
      tipo: "MENSAGEM_ENVIADA",
      pasta: feito.pasta,
      detalhes: { mensagemId: envio.id, texto, enviadoEm: agora, etapaNome: envio.etapa.nome, imobiliaria: envio.imobiliaria },
    },
  ]);
  return envio;
}

/** Devolve à fila se `vale` ainda for verdade dentro da transação. */
async function retornar(db: Firestore, id: string, vale: (p: PastaOperacional) => boolean, motivo: MotivoRetorno, agora: string) {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return null;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    if (!vale(pasta)) return null;
    t.update(ref, camposDeRetorno(motivo, agora));
    return pasta;
  });
}

/** false = a pasta não está aguardando. */
export async function retomarPasta(db: Firestore, id: string, autor: Autor, agora = new Date().toISOString()): Promise<boolean> {
  const pasta = await retornar(db, id, (p) => p.statusOperacional === "AGUARDANDO", "MANUAL", agora);
  if (pasta) await registrarEventos(db, autor, [eventoDeRetorno(pasta, "MANUAL")]);
  return !!pasta;
}

/**
 * Grava o retorno das esperas vencidas. Não há agendador: roda quando alguém abre a fila, e
 * atualiza a lista recebida.
 */
export async function retornarVencidas(db: Firestore, pastas: PastaOperacional[], agora = new Date().toISOString()): Promise<PastaOperacional[]> {
  const vencidas = pastas.filter((p) => esperaVencida(p, new Date(agora)));
  if (!vencidas.length) return pastas;
  const eventos: EventoPendente[] = [];
  const voltaram = new Set<string>();
  for (const { id } of vencidas) {
    const antes = await retornar(db, id, (p) => esperaVencida(p, new Date(agora)), "PRAZO_VENCIDO", agora);
    if (!antes) continue;
    voltaram.add(id);
    eventos.push(eventoDeRetorno(antes, "PRAZO_VENCIDO"));
  }
  await registrarEventos(db, SISTEMA, eventos);
  return pastas.map((p) => {
    if (!voltaram.has(p.id)) return p;
    const { aguardandoDesde: _d, aguardandoPrazoEm: _p, aguardandoMotivo: _m, aguardandoPorUid: _u, aguardandoPorNome: _n, ...resto } = p;
    return { ...resto, statusOperacional: "ATIVO", retornoEm: agora, retornoMotivo: "PRAZO_VENCIDO" };
  });
}
