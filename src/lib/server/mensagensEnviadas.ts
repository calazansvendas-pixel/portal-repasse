// Histórico de "Mensagem Enviada": pastas_operacionais/{id}/mensagens_enviadas. O documento da pasta
// guarda só o resumo, para a fila não carregar os textos.
//
// Transição: a versão anterior do portal grava no array `mensagensEnviadas` do próprio documento. Até o
// array ser retirado, o histórico é a união dos dois (pelo id), e vale a invariante
//   total = totalMensagensEnviadas (só o que nasceu na subcoleção) + tamanho do array.
import type { Firestore } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { COLECAO_PASTAS, type PastaOperacional, type ResumoDoEnvio } from "@/lib/kanban/pastas";
import type { MensagemEnviada } from "@/lib/types";

export const COLECAO_ENVIOS = "mensagens_enviadas";

export const resumoDe = (m: MensagemEnviada): ResumoDoEnvio => ({ em: m.enviadoEm, porUid: m.enviadoPorUid, porNome: m.enviadoPorNome });

const maisRecente = (resumos: (ResumoDoEnvio | undefined)[]) =>
  resumos.reduce<ResumoDoEnvio | undefined>((melhor, r) => (r && (!melhor || r.em > melhor.em) ? r : melhor), undefined);

/** A pasta como vai para a tela: sem o array antigo, só com o total e o último envio. */
export function resumirEnvios<T extends PastaOperacional>(pasta: T): T {
  const { mensagensEnviadas: antigas = [], ...resto } = pasta;
  const total = (pasta.totalMensagensEnviadas ?? 0) + antigas.length;
  if (!total) return resto as T;
  return { ...resto, totalMensagensEnviadas: total, ultimaMensagemEnviada: maisRecente([pasta.ultimaMensagemEnviada, ...antigas.map(resumoDe)]) } as T;
}

/** O histórico completo, do mais novo para o mais antigo. null = pasta não existe. */
export async function listarMensagensEnviadas(db: Firestore, id: string): Promise<MensagemEnviada[] | null> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const [pasta, envios] = await Promise.all([ref.get(), ref.collection(COLECAO_ENVIOS).get()]);
  if (!pasta.exists) return null;
  const antigas = (pasta.data() as PastaOperacional).mensagensEnviadas ?? [];
  const porId = new Map([...antigas, ...envios.docs.map((d) => d.data() as MensagemEnviada)].map((m) => [m.id, m]));
  return [...porId.values()].sort((a, b) => b.enviadoEm.localeCompare(a.enviadoEm));
}

/**
 * Leva o array antigo de uma pasta para a subcoleção. Pode ser repetida: o id do documento é o da
 * mensagem. Sem `retirarArray`, o array fica (a versão anterior ainda o lê); com ele, o array sai na
 * mesma transação e o total passa a contar essas mensagens. Devolve quantas mensagens o array tinha.
 */
export async function migrarHistoricoDaPasta(db: Firestore, id: string, { retirarArray = false } = {}): Promise<number> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return 0;
    const pasta = snap.data() as PastaOperacional;
    const antigas = pasta.mensagensEnviadas ?? [];
    if (!antigas.length) return 0;
    for (const m of antigas) t.set(ref.collection(COLECAO_ENVIOS).doc(m.id), m);
    t.update(ref, {
      ultimaMensagemEnviada: maisRecente([pasta.ultimaMensagemEnviada, ...antigas.map(resumoDe)]),
      ...(retirarArray ? { mensagensEnviadas: FieldValue.delete(), totalMensagensEnviadas: FieldValue.increment(antigas.length) } : {}),
    });
    return antigas.length;
  });
}
