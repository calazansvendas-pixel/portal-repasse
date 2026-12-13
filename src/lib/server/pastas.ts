// Pastas do Kanban no Firestore. Só o servidor (Admin SDK) lê e grava.
// Importar nunca apaga nada: cada planilha acrescenta uma entrada ao histórico da pasta.
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { COLECAO_REGRAS, ORIGEM_SUGERIDA, regraPadrao } from "@/lib/etapas/regras";
import { COLECAO_PASTAS, chaveChecklist, chavePasta, type Importacao, type PastaOperacional } from "@/lib/kanban/pastas";
import { documentosDaPasta } from "@/lib/kanban/documentos";
import {
  COLECAO_LOTES,
  aplicarLinha,
  estadoDaPasta,
  reverterPasta,
  type LoteImportacao,
  type ResumoExclusao,
} from "@/lib/kanban/lotes";
import type { LinhaImportada } from "@/lib/kanban/planilha";
import { ANALISTA_PADRAO } from "@/lib/services/taskRouter";
import { normalize } from "@/lib/utils/texto";

type Autor = { uid: string; nome: string | null };

export interface ResumoImportacao {
  importId: string;
  novas: number;
  atualizadas: number;
  mudaramDeEtapa: number;
  regrasSugeridas: string[];
}

export const idDaPasta = (linha: LinhaImportada) => createHash("sha256").update(chavePasta(linha)).digest("hex").slice(0, 40);

export async function listarPastas(db: Firestore): Promise<PastaOperacional[]> {
  const snap = await db.collection(COLECAO_PASTAS).get();
  return snap.docs.map((d) => {
    // As cópias usadas só para desfazer um lote não precisam ir para a tela.
    const { estadoBase: _, historicoImportacoes, ...pasta } = d.data() as PastaOperacional;
    return { ...pasta, id: d.id, historicoImportacoes: historicoImportacoes.map(({ linha: _linha, ...h }) => h) };
  });
}

// A mesma pasta repetida no arquivo vale uma vez (a última linha).
const semRepetidas = (linhas: LinhaImportada[]) => [...new Map(linhas.map((l) => [idDaPasta(l), l])).entries()];

export interface ItemPrevia {
  linha: LinhaImportada;
  situacao: "nova" | "mudou" | "mesma";
  /** Etapa em que a pasta está hoje; null quando é nova. */
  etapaAnterior: string | null;
}

/** Compara a planilha com o que já está no banco. Só lê. */
export async function conferirImportacao(db: Firestore, linhas: LinhaImportada[]): Promise<ItemPrevia[]> {
  const unicas = semRepetidas(linhas);
  const colecao = db.collection(COLECAO_PASTAS);
  const itens: ItemPrevia[] = [];
  for (let i = 0; i < unicas.length; i += 300) {
    const grupo = unicas.slice(i, i + 300);
    const existentes = await db.getAll(...grupo.map(([id]) => colecao.doc(id)));
    grupo.forEach(([, linha], j) => {
      const etapaAnterior = existentes[j].exists ? (existentes[j].data() as PastaOperacional).etapa : null;
      itens.push({ linha, etapaAnterior, situacao: etapaAnterior === null ? "nova" : etapaAnterior === linha.etapa ? "mesma" : "mudou" });
    });
  }
  return itens;
}

export async function importarPastas(
  db: Firestore,
  linhas: LinhaImportada[],
  nomeArquivo: string,
  autor: Autor,
  agora: string
): Promise<ResumoImportacao> {
  const unicas = semRepetidas(linhas);
  const importId = `${agora.replace(/\D/g, "").slice(0, 14)}-${randomBytes(4).toString("hex")}`;
  const resumo: ResumoImportacao = { importId, novas: 0, atualizadas: 0, mudaramDeEtapa: 0, regrasSugeridas: [] };
  const colecao = db.collection(COLECAO_PASTAS);
  // O lote é registrado antes das pastas: se a gravação parar no meio, ele ainda pode ser excluído.
  const refLote = db.collection(COLECAO_LOTES).doc(importId);
  const registro: LoteImportacao = {
    importId,
    nomeArquivo,
    dataHoraImportacao: agora,
    importadoPorNome: autor.nome ?? "",
    totalLinhas: linhas.length,
    pastasCriadas: 0,
    pastasAtualizadas: 0,
  };
  await refLote.set(registro);

  for (let i = 0; i < unicas.length; i += 300) {
    const grupo = unicas.slice(i, i + 300);
    const existentes = await db.getAll(...grupo.map(([id]) => colecao.doc(id)));
    const lote = db.batch();
    grupo.forEach(([id, linha], j) => {
      const ref = colecao.doc(id);
      const antes = existentes[j].exists ? (existentes[j].data() as PastaOperacional) : null;
      const observacao = [linha.motivo && `Motivo: ${linha.motivo}`, linha.observacao].filter(Boolean).join(" · ");
      const entrada: Importacao = { dataHora: agora, nomeArquivo, etapa: linha.etapa, observacao, importId, linha };
      if (!antes) {
        resumo.novas++;
        // `create` nunca sobrescreve uma pasta que já exista.
        lote.create(ref, { ...aplicarLinha(null, linha, agora), criadoEm: agora, importIdOrigem: importId, historicoImportacoes: [entrada] });
        return;
      }
      resumo.atualizadas++;
      if (antes.etapa !== linha.etapa) resumo.mudaramDeEtapa++;
      // Pasta de antes do registro de lotes: guarda como ela estava, para poder voltar.
      const semFoto = !antes.estadoBase && antes.historicoImportacoes.some((h) => !h.linha);
      lote.update(ref, {
        ...aplicarLinha(estadoDaPasta(antes), linha, agora),
        ...(semFoto ? { estadoBase: estadoDaPasta(antes) } : {}),
        historicoImportacoes: FieldValue.arrayUnion(entrada),
      });
    });
    await lote.commit();
  }
  await refLote.update({ pastasCriadas: resumo.novas, pastasAtualizadas: resumo.atualizadas });

  resumo.regrasSugeridas = await gravarRegrasSugeridas(db, [...new Set(unicas.map(([, l]) => l.etapa))], autor, agora);
  return resumo;
}

/** Da planilha mais recente para a mais antiga. */
export async function listarLotes(db: Firestore): Promise<LoteImportacao[]> {
  const snap = await db.collection(COLECAO_LOTES).get();
  return snap.docs.map((d) => d.data() as LoteImportacao).sort((a, b) => b.dataHoraImportacao.localeCompare(a.dataHoraImportacao));
}

/**
 * Desfaz só o que o lote fez: remove os cards que só existiam por causa dele e devolve os demais ao
 * estado anterior, sem tocar no checklist. Pode ser repetida se parar no meio. null = lote não existe.
 */
export async function excluirLote(db: Firestore, importId: string): Promise<ResumoExclusao | null> {
  const refLote = db.collection(COLECAO_LOTES).doc(importId);
  if (!(await refLote.get()).exists) return null;
  const snap = await db.collection(COLECAO_PASTAS).get();
  const afetadas = snap.docs.filter((d) => (d.data() as PastaOperacional).historicoImportacoes.some((h) => h.importId === importId));
  const resumo: ResumoExclusao = { removidas: 0, restauradas: 0 };

  for (let i = 0; i < afetadas.length; i += 20) {
    await Promise.all(
      afetadas.slice(i, i + 20).map(async (d) => {
        const ref = db.collection(COLECAO_PASTAS).doc(d.id);
        // Relê dentro da transação: outra importação ou marcação pode ter acontecido agora.
        const feito = await db.runTransaction(async (t) => {
          const atual = await t.get(ref);
          const volta = atual.exists ? reverterPasta(atual.data() as PastaOperacional, importId) : null;
          if (volta?.tipo === "remover") t.delete(ref);
          if (volta?.tipo === "restaurar") {
            t.update(ref, {
              ...volta.estado,
              criadoEm: volta.criadoEm,
              importIdOrigem: volta.importIdOrigem ?? FieldValue.delete(),
              historicoImportacoes: volta.historico,
            });
          }
          return volta?.tipo;
        });
        if (feito === "remover") resumo.removidas++;
        if (feito === "restaurar") resumo.restauradas++;
      })
    );
  }
  await refLote.delete();
  return resumo;
}

/** Grava a política oficial das etapas que ainda não têm nada salvo. O que já existe não é tocado. */
async function gravarRegrasSugeridas(db: Firestore, codigos: string[], autor: Autor, agora: string): Promise<string[]> {
  const colecao = db.collection(COLECAO_REGRAS);
  const existentes = await db.getAll(...codigos.map((c) => colecao.doc(c)));
  const faltando = codigos.filter((_, i) => !existentes[i].exists);
  if (!faltando.length) return [];

  // As etapas de analista já nascem com a pessoa da política, se a conta existir e estiver ativa.
  const usuarios = await db.collection("users").get();
  const analista = usuarios.docs.find(
    (d) => d.data().ativo === true && normalize(String(d.data().nome ?? "")).split(" ")[0] === normalize(ANALISTA_PADRAO)
  );

  const gravadas: string[] = [];
  for (const codigo of faltando.sort()) {
    const padrao = regraPadrao(codigo);
    const fixa = padrao.cargo === "analista" && analista;
    const resumo = "Política oficial gravada automaticamente na importação.";
    const regra = {
      ...padrao,
      colaboradorId: fixa ? analista.id : "",
      colaboradorNome: fixa ? String(analista.data().nome) : "",
      origem: ORIGEM_SUGERIDA,
      removida: false,
      ultimaAlteracao: { porNome: "Sugestão automática", em: agora, resumo },
    };
    const lote = db.batch();
    lote.create(colecao.doc(codigo), regra);
    lote.create(colecao.doc(codigo).collection("historico").doc(), { porId: autor.uid, porNome: autor.nome ?? "", em: agora, resumo });
    try {
      await lote.commit();
      gravadas.push(codigo);
    } catch (e) {
      // Alguém salvou a regra no meio do caminho: a dele vale.
      if (!(await colecao.doc(codigo).get()).exists) throw e;
    }
  }
  return gravadas;
}

/** Baixa (ou desfaz) um documento. false = a pasta ou o item não existe. */
export async function marcarDocumento(db: Firestore, id: string, documento: string, marcado: boolean): Promise<boolean> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const snap = await ref.get();
  if (!snap.exists || !documentosDaPasta(snap.data() as PastaOperacional).some((d) => d.id === documento)) return false;
  // Item a item: duas pessoas marcando ao mesmo tempo não se sobrescrevem.
  await ref.update({ "checklist.documentos": marcado ? FieldValue.arrayUnion(documento) : FieldValue.arrayRemove(documento) });
  return true;
}

/** false = pasta não existe. */
export async function marcarChecklist(db: Firestore, id: string, etapa: string, marcados: string[]): Promise<boolean> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  if (!(await ref.get()).exists) return false;
  await ref.update({ [`checklist.${chaveChecklist(etapa)}`]: marcados });
  return true;
}
