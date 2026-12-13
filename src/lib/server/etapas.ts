// Regras das 26 etapas no Firestore. Só o servidor (Admin SDK) lê e grava; cada gravação acrescenta
// um registro em configuracoes_etapas/{id}/historico, que nunca é alterado nem apagado.
import type { Firestore } from "firebase-admin/firestore";
import { mensagensSugeridas } from "@/lib/etapas/mensagens";
import { COLECAO_REGRAS, MENSAGEM_CONFLITO, ORIGEM_SUGERIDA, ehGeral, idDaRegra, regraPadrao, resumirMudancas, type DadosRegra, type Regra } from "@/lib/etapas/regras";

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
 * Grava um card. `idOriginal` é a regra que estava na tela e `versaoEsperada` é a data da última
 * alteração que ela mostrava (null = nunca salva):
 *  - se a regra gravada mudou ou foi removida desde então, nada é salvo (conflito);
 *  - card geral com praça/produto escolhidos cria uma exceção e deixa a geral como está;
 *  - exceção que mudou de escopo é movida;
 *  - nunca sobrescreve outra regra que já ocupe o escopo escolhido.
 */
export async function salvarRegra(
  db: Firestore,
  dados: DadosRegra,
  idOriginal: string,
  versaoEsperada: string | null,
  autor: Autor
): Promise<Regra | Falha> {
  const id = idDaRegra(dados.codigo, dados.praca, dados.produto);
  const colecao = db.collection(COLECAO_REGRAS);
  const alvo = colecao.doc(id);
  const veioDeExcecao = idOriginal.startsWith(`${dados.codigo}__`);
  const original = veioDeExcecao && idOriginal !== id ? colecao.doc(idOriginal) : null;
  const porNome = autor.nome ?? "";

  return db.runTransaction(async (t) => {
    const [snapAlvo, snapOriginal] = await Promise.all([t.get(alvo), original ? t.get(original) : null]);
    // Documento do card que estava na tela. Card geral que vira exceção não altera nenhum já salvo.
    const naTela = idOriginal === id ? snapAlvo : snapOriginal;
    if (naTela?.exists) {
      const salvo = naTela.data()!;
      if (salvo.removida === true || (salvo.ultimaAlteracao?.em ?? null) !== versaoEsperada) {
        return { erro: MENSAGEM_CONFLITO, status: 409, conflito: true as const };
      }
    }
    const existente = snapAlvo.exists && snapAlvo.data()!.removida !== true ? (snapAlvo.data() as Regra) : null;
    if (existente && idOriginal !== id) return { erro: "Já existe uma regra para essa etapa, praça e produto. Edite o card dela.", status: 409 };

    const antes = existente ?? (snapOriginal?.data() as Regra | undefined) ?? regraPadrao(dados.codigo);
    const em = new Date().toISOString();
    const criouExcecao = !existente && !ehGeral(dados) && !snapOriginal?.exists;
    const resumo = `${criouExcecao ? "Exceção criada. " : ""}${resumirMudancas(antes, dados)}`;
    const regra: Regra = { ...dados, id, ultimaAlteracao: { porNome, em, resumo } };

    t.set(alvo, { ...regra, removida: false });
    t.create(alvo.collection("historico").doc(), { porId: autor.uid, porNome, em, resumo, depois: dados });
    if (original && snapOriginal?.exists) {
      t.set(original, { removida: true }, { merge: true });
      t.create(original.collection("historico").doc(), { porId: autor.uid, porNome, em, resumo: `Movida para ${id}` });
    }
    return regra;
  });
}

/** Só exceções saem; a regra geral sempre existe. O documento e o histórico ficam. */
export async function removerExcecao(db: Firestore, id: string, autor: Autor): Promise<Falha | null> {
  if (!id.includes("__") || id.includes("/")) return { erro: "Só uma exceção pode ser removida.", status: 400 };
  const ref = db.collection(COLECAO_REGRAS).doc(id);
  if (!(await ref.get()).exists) return { erro: "Regra não encontrada.", status: 404 };
  const em = new Date().toISOString();
  const lote = db.batch();
  lote.set(ref, { removida: true }, { merge: true });
  lote.create(ref.collection("historico").doc(), { porId: autor.uid, porNome: autor.nome ?? "", em, resumo: "Exceção removida" });
  await lote.commit();
  return null;
}
