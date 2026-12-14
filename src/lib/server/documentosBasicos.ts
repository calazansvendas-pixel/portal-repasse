// A lista básica de documentos no banco: configuracoes/documentosBasicos. As regras do Firestore não
// deixam o navegador gravar esse documento; a gravação passa pela API (Dono e Administrador).
import type { Firestore } from "firebase-admin/firestore";
import { definirDocumentosBasicos, lerDocumentosBasicos, listaPadrao, type DocumentoBasico } from "@/lib/kanban/documentos";
import type { Autor } from "@/lib/server/auditoria";

const referencia = (db: Firestore) => db.collection("configuracoes").doc("documentosBasicos");

/** Lê a lista e a põe em vigor. Sem nada gravado, vale o padrão. Não grava. */
export async function carregarDocumentosBasicos(db: Firestore): Promise<DocumentoBasico[]> {
  const snap = await referencia(db).get();
  const lida = snap.exists ? lerDocumentosBasicos(snap.data()?.itens) : listaPadrao();
  const itens = typeof lida === "string" ? listaPadrao() : lida;
  definirDocumentosBasicos(itens);
  return itens;
}

/** A primeira abertura no Painel grava o padrão. O que já existe não é tocado. */
export async function iniciarDocumentosBasicos(db: Firestore, agora = new Date().toISOString()): Promise<DocumentoBasico[]> {
  const ref = referencia(db);
  await db.runTransaction(async (t) => {
    if (!(await t.get(ref)).exists) t.set(ref, { itens: listaPadrao(), atualizadoEm: agora, atualizadoPorNome: "Sistema" });
  });
  return carregarDocumentosBasicos(db);
}

/** Grava a lista já validada. A anterior fica no histórico. */
export async function salvarDocumentosBasicos(db: Firestore, itens: DocumentoBasico[], autor: Autor, agora = new Date().toISOString()): Promise<DocumentoBasico[]> {
  const ref = referencia(db);
  await db.runTransaction(async (t) => {
    const antes = await t.get(ref);
    t.set(ref.collection("historico").doc(), { porId: autor.uid, porNome: autor.nome ?? "", em: agora, anterior: antes.exists ? (antes.data()?.itens ?? []) : listaPadrao() });
    t.set(ref, { itens, atualizadoEm: agora, atualizadoPorNome: autor.nome ?? "" });
  });
  definirDocumentosBasicos(itens);
  return itens;
}
