// Catálogo de empreendimentos no Firestore. Só o servidor (Admin SDK) grava.
import type { Firestore } from "firebase-admin/firestore";
import { chaveEmpreendimento, limparNomeEmpreendimento, type Empreendimento, type OrigemEmpreendimento, type VinculosEmpreendimento } from "@/lib/empreendimentos";

export const COLECAO_EMPREENDIMENTOS = "empreendimentos";

/** O id vem do nome normalizado: o próprio banco recusa um duplicado. */
const idDe = (chave: string) => Buffer.from(chave, "utf8").toString("base64url");

export async function listarEmpreendimentos(db: Firestore): Promise<Empreendimento[]> {
  const snap = await db.collection(COLECAO_EMPREENDIMENTOS).get();
  return snap.docs.map((d) => ({ ...(d.data() as Empreendimento), id: d.id })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

async function criar(db: Firestore, nome: string, praca: string, origem: OrigemEmpreendimento, autor: string): Promise<Empreendimento | null> {
  const id = idDe(chaveEmpreendimento(nome));
  const novo: Empreendimento = { id, nome, praca, ativo: true, origem, criadoEm: new Date().toISOString(), criadoPorNome: autor };
  const ref = db.collection(COLECAO_EMPREENDIMENTOS).doc(id);
  try {
    // `create` nunca sobrescreve: um cadastro existente (mesmo desmarcado) fica como está.
    await ref.create(novo);
    return novo;
  } catch (e) {
    if ((await ref.get()).exists) return null;
    throw e;
  }
}

/** Devolve o cadastro novo ou a mensagem de erro. */
export async function adicionarEmpreendimento(db: Firestore, nomeBruto: unknown, praca: unknown, autor: string): Promise<Empreendimento | string> {
  const nome = typeof nomeBruto === "string" ? limparNomeEmpreendimento(nomeBruto) : "";
  if (!nome) return "Digite o nome do empreendimento.";
  const novo = await criar(db, nome, typeof praca === "string" ? praca.trim().slice(0, 60) : "", "manual", autor);
  return novo ?? `"${nome}" já está no catálogo.`;
}

/** false = não existe. */
export async function alterarEmpreendimento(db: Firestore, id: string, campos: { ativo?: unknown; praca?: unknown }): Promise<boolean> {
  const ref = db.collection(COLECAO_EMPREENDIMENTOS).doc(id);
  if (!(await ref.get()).exists) return false;
  const mudancas: Partial<Empreendimento> = {};
  if (typeof campos.ativo === "boolean") mudancas.ativo = campos.ativo;
  if (typeof campos.praca === "string") mudancas.praca = campos.praca.trim().slice(0, 60);
  await ref.set(mudancas, { merge: true });
  return true;
}

export async function excluirEmpreendimento(db: Firestore, id: string): Promise<boolean> {
  const ref = db.collection(COLECAO_EMPREENDIMENTOS).doc(id);
  if (!(await ref.get()).exists) return false;
  await ref.delete();
  return true;
}

/** Conta, para cada empreendimento, os colaboradores vinculados. */
export async function comVinculos(db: Firestore, lista: Empreendimento[]): Promise<(Empreendimento & { vinculos: VinculosEmpreendimento })[]> {
  const usuarios = await db.collection("users").get();
  const pessoas = usuarios.docs.map((d) => ((d.data().produtosAtuacao ?? []) as string[]).map(chaveEmpreendimento));
  return lista.map((e) => {
    const chave = chaveEmpreendimento(e.nome);
    return { ...e, vinculos: { colaboradores: pessoas.filter((p) => p.includes(chave)).length } };
  });
}
