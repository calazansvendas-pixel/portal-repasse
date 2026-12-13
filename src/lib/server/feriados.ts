// Lista de feriados no banco. A coleção não tem regra no Firestore: o navegador não a lê nem grava,
// tudo passa pelas rotas de API.
import type { Firestore } from "firebase-admin/firestore";
import { FERIADOS_PADRAO, ordenarFeriados, type Feriado } from "@/lib/kanban/feriados";

const MAXIMO = 500;
const referencia = (db: Firestore) => db.collection("configuracoes_feriados").doc("lista");

/** Na primeira leitura, grava a lista base. Lista esvaziada à mão continua vazia. */
export async function lerFeriados(db: Firestore): Promise<Feriado[]> {
  const ref = referencia(db);
  const atual = await ref.get();
  if (atual.exists) return (atual.data()?.feriados ?? []) as Feriado[];
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (snap.exists) return (snap.data()?.feriados ?? []) as Feriado[];
    t.set(ref, { feriados: FERIADOS_PADRAO, atualizadoEm: new Date().toISOString(), atualizadoPorNome: "Sistema" });
    return FERIADOS_PADRAO;
  });
}

async function alterar(db: Firestore, autor: string, mudar: (lista: Feriado[]) => Feriado[] | null): Promise<Feriado[] | null> {
  await lerFeriados(db);
  const ref = referencia(db);
  return db.runTransaction(async (t) => {
    const lista = mudar(((await t.get(ref)).data()?.feriados ?? []) as Feriado[]);
    if (lista) t.set(ref, { feriados: lista, atualizadoEm: new Date().toISOString(), atualizadoPorNome: autor });
    return lista;
  });
}

/** null = a data já está na lista (ou a lista está cheia). */
export const adicionarFeriado = (db: Firestore, feriado: Feriado, autor: string) =>
  alterar(db, autor, (lista) => (lista.length >= MAXIMO || lista.some((f) => f.data === feriado.data) ? null : ordenarFeriados([...lista, feriado])));

/** null = a data não estava na lista. */
export const removerFeriado = (db: Firestore, data: string, autor: string) =>
  alterar(db, autor, (lista) => (lista.some((f) => f.data === data) ? lista.filter((f) => f.data !== data) : null));
