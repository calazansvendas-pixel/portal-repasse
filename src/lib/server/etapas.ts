// Regras das 26 etapas no Firestore. Só o servidor (Admin SDK) lê e grava; cada gravação acrescenta
// um registro em configuracoes_etapas/{id}/historico, que nunca é alterado nem apagado.
import type { Firestore } from "firebase-admin/firestore";
import { mensagensSugeridas } from "@/lib/etapas/mensagens";
import { COLECAO_REGRAS, MENSAGEM_CONFLITO, ORIGEM_SUGERIDA, cardNoMesmoEscopo, ehCardDaEtapa, mensagemDuplicado, regraPadrao, resumirMudancas, type DadosRegra, type Regra } from "@/lib/etapas/regras";

type Autor = { uid: string; nome: string | null };
export type Falha = { erro: string; status: number; conflito?: true };

export async function listarRegras(db: Firestore): Promise<Regra[]> {
  const snap = await db.collection(COLECAO_REGRAS).get();
  return snap.docs
    .filter((d) => d.data().removida !== true)
    .map((d) => {
      const regra = { ...(d.data() as Regra), id: d.id };
      // Sugestão que nenhum gestor salvou acompanha o texto atual, sem regravar o banco.
      return regra.origem === ORIGEM_SUGERIDA ? { ...regra, mensagens: mensagensSugeridas(regra.codigo) } : regra;
    });
}

/**
 * Grava um card. `id` é o card que estava na tela e `versaoEsperada` é a data da última alteração
 * que ele mostrava (null = nunca salvo):
 *  - se o card gravado mudou ou foi removido desde então, nada é salvo (conflito);
 *  - dois cards da mesma etapa nunca ficam com a mesma praça e produto.
 */
export async function salvarRegra(
  db: Firestore,
  dados: DadosRegra,
  id: string,
  versaoEsperada: string | null,
  autor: Autor
): Promise<Regra | Falha> {
  if (!ehCardDaEtapa(id, dados.codigo)) return { erro: "Card inválido para esta etapa.", status: 400 };
  const colecao = db.collection(COLECAO_REGRAS);
  const alvo = colecao.doc(id);
  const porNome = autor.nome ?? "";

  return db.runTransaction(async (t) => {
    const [snapAlvo, daEtapa] = await Promise.all([t.get(alvo), t.get(colecao.where("codigo", "==", dados.codigo))]);
    const salvo = snapAlvo.exists ? (snapAlvo.data() as Regra & { removida?: boolean }) : null;
    if (salvo ? salvo.removida === true || (salvo.ultimaAlteracao?.em ?? null) !== versaoEsperada : versaoEsperada !== null) {
      return { erro: MENSAGEM_CONFLITO, status: 409, conflito: true as const };
    }

    const cards = daEtapa.docs.filter((d) => d.data().removida !== true).map((d) => ({ ...(d.data() as Regra), id: d.id }));
    // Principal nunca salvo continua valendo como geral.
    let principal = cards.find((c) => c.id === dados.codigo);
    if (!principal) cards.push((principal = regraPadrao(dados.codigo)));
    if (cardNoMesmoEscopo(cards, dados, id)) return { erro: mensagemDuplicado(dados), status: 409 };

    const em = new Date().toISOString();
    const criou = !salvo && id !== dados.codigo;
    const resumo = `${criou ? "Card criado. " : ""}${resumirMudancas(salvo ?? principal, dados)}`;
    const regra: Regra = { ...dados, id, ultimaAlteracao: { porNome, em, resumo } };

    t.set(alvo, { ...regra, removida: false });
    t.create(alvo.collection("historico").doc(), { porId: autor.uid, porNome, em, resumo, depois: dados });
    return regra;
  });
}

/** Só cards criados pelo gestor saem; o principal da etapa sempre existe. O documento e o histórico ficam. */
export async function removerExcecao(db: Firestore, id: string, autor: Autor): Promise<Falha | null> {
  if (!id.includes("__") || id.includes("/")) return { erro: "Só um card adicional pode ser excluído.", status: 400 };
  const ref = db.collection(COLECAO_REGRAS).doc(id);
  if (!(await ref.get()).exists) return { erro: "Regra não encontrada.", status: 404 };
  const em = new Date().toISOString();
  const lote = db.batch();
  lote.set(ref, { removida: true }, { merge: true });
  lote.create(ref.collection("historico").doc(), { porId: autor.uid, porNome: autor.nome ?? "", em, resumo: "Card excluído" });
  await lote.commit();
  return null;
}
