// Freio do "Criar conta" (rota pública): poucas tentativas por IP em cada janela. Fica no Firestore
// porque as funções da Vercel não compartilham memória. Coleção sem regra: o navegador não lê nem grava.
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export const COLECAO_LIMITES = "limites_cadastro";
// Folga para uma equipe inteira se cadastrando pelo mesmo Wi-Fi.
export const TENTATIVAS_POR_JANELA = 10;
export const JANELA_MS = 60 * 60 * 1000;

/** false = passou do limite. Conta a tentativa; o IP é guardado só como hash. */
export async function registrarTentativaDeCadastro(db: Firestore, ip: string, agora = Date.now()): Promise<boolean> {
  const ref = db.collection(COLECAO_LIMITES).doc(createHash("sha256").update(ip).digest("hex").slice(0, 32));
  return db.runTransaction(async (t) => {
    const atual = (await t.get(ref)).data() as { inicio: number; tentativas: number } | undefined;
    const janela = atual && agora - atual.inicio < JANELA_MS ? atual : { inicio: agora, tentativas: 0 };
    if (janela.tentativas >= TENTATIVAS_POR_JANELA) return false;
    t.set(ref, { inicio: janela.inicio, tentativas: janela.tentativas + 1 });
    return true;
  });
}
