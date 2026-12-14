// A lista básica de documentos no banco: configuracoes/documentosBasicos. As regras do Firestore não
// deixam o navegador gravar esse documento; a gravação passa pela API (Dono e Administrador).
import type { Firestore } from "firebase-admin/firestore";
import { definirDocumentosBasicos, lerDocumentosBasicos, listaPadrao, type DocumentoBasico } from "@/lib/kanban/documentos";
import type { Autor } from "@/lib/server/auditoria";

export interface ListaVersionada {
  itens: DocumentoBasico[];
  /** `atualizadoEm` da lista gravada. */
  versao: string;
}

const referencia = (db: Firestore) => db.collection("configuracoes").doc("documentosBasicos");

/** Lê a lista e a põe em vigor. Sem nada gravado, vale o padrão. Não grava. */
export async function carregarDocumentosBasicos(db: Firestore): Promise<DocumentoBasico[]> {
  const snap = await referencia(db).get();
  const lida = snap.exists ? lerDocumentosBasicos(snap.data()?.itens) : listaPadrao();
  const itens = typeof lida === "string" ? listaPadrao() : lida;
  definirDocumentosBasicos(itens);
  return itens;
}

/** Para a fila: se a leitura falhar, vale a lista padrão em vez de a tela não abrir. */
export async function carregarDocumentosBasicosOuPadrao(db: Firestore): Promise<DocumentoBasico[]> {
  try {
    return await carregarDocumentosBasicos(db);
  } catch (e) {
    console.error("[documentos-basicos] leitura falhou, usando a lista padrão:", e);
    definirDocumentosBasicos(null);
    return listaPadrao();
  }
}

/** A primeira abertura no Painel grava o padrão. O que já existe não é tocado. */
export async function iniciarDocumentosBasicos(db: Firestore, agora = new Date().toISOString()): Promise<ListaVersionada> {
  const ref = referencia(db);
  const gravado = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (snap.exists) return snap.data()!;
    const novo = { itens: listaPadrao(), atualizadoEm: agora, atualizadoPorNome: "Sistema" };
    t.set(ref, novo);
    return novo;
  });
  // Lista e versão saem da mesma leitura.
  const lida = lerDocumentosBasicos(gravado.itens);
  const itens = typeof lida === "string" ? listaPadrao() : lida;
  definirDocumentosBasicos(itens);
  return { itens, versao: String(gravado.atualizadoEm ?? "") };
}

/**
 * Grava a lista já validada. A anterior fica no histórico. `versao` é a que a tela abriu: se outra
 * pessoa salvou depois, nada é gravado e volta o nome dela.
 */
export async function salvarDocumentosBasicos(
  db: Firestore,
  itens: DocumentoBasico[],
  versao: string,
  autor: Autor,
  agora = new Date().toISOString()
): Promise<ListaVersionada | { conflito: true; porNome: string }> {
  const ref = referencia(db);
  const conflito = await db.runTransaction(async (t) => {
    const antes = await t.get(ref);
    if (antes.exists && String(antes.data()?.atualizadoEm ?? "") !== versao) return { conflito: true as const, porNome: String(antes.data()?.atualizadoPorNome ?? "") };
    t.set(ref.collection("historico").doc(), { porId: autor.uid, porNome: autor.nome ?? "", em: agora, anterior: antes.exists ? (antes.data()?.itens ?? []) : listaPadrao() });
    t.set(ref, { itens, atualizadoEm: agora, atualizadoPorNome: autor.nome ?? "" });
    return null;
  });
  if (conflito) return conflito;
  definirDocumentosBasicos(itens);
  return { itens, versao: agora };
}
