// Dados do relatório comparativo: lê as pastas e os lotes e entrega o que a tela precisa.
import type { Firestore } from "firebase-admin/firestore";
import { COLECAO_PASTAS, distribuir, type PastaOperacional } from "@/lib/kanban/pastas";
import type { LoteDoRelatorio, PastaDoRelatorio } from "@/lib/kanban/relatorios";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { listarLotes } from "@/lib/server/pastas";

export interface DadosDoRelatorio {
  /** Do mais recente para o mais antigo. */
  lotes: LoteDoRelatorio[];
  pastas: PastaDoRelatorio[];
}

/** Só lê. A pasta vai enxuta: sem checklist, notas nem mensagens. */
export async function montarRelatorio(db: Firestore): Promise<DadosDoRelatorio> {
  const [lotes, snap, regras, empreendimentos] = await Promise.all([
    listarLotes(db),
    db.collection(COLECAO_PASTAS).get(),
    listarRegras(db),
    listarEmpreendimentos(db),
  ]);
  const catalogo = empreendimentos.map((e) => ({ nome: e.nome, praca: e.praca }));
  const pastas = snap.docs.map((d): PastaDoRelatorio => {
    const pasta = { ...(d.data() as PastaOperacional), id: d.id };
    const { praca, responsavel } = distribuir(pasta, regras, catalogo);
    return {
      id: d.id,
      numero: pasta.numero ?? "",
      cliente: pasta.cliente,
      empreendimento: pasta.empreendimento ?? "",
      praca,
      responsavel,
      etapa: pasta.etapa,
      abasPresentes: pasta.abasPresentes ?? [],
      entradas: (pasta.historicoImportacoes ?? []).flatMap((h) => (h.importId ? [{ importId: h.importId, etapa: h.etapa, abas: h.linha?.abasPresentes ?? [] }] : [])),
    };
  });
  return {
    lotes: lotes.map(({ importId, nomeArquivo, dataHoraImportacao, totalLinhas, abas, linhasBrutas, pastasUnicas, repetidasEntreAbas }) => ({
      importId,
      nomeArquivo,
      dataHoraImportacao,
      totalLinhas,
      ...(abas ? { abas } : {}),
      ...(linhasBrutas !== undefined ? { linhasBrutas } : {}),
      ...(pastasUnicas !== undefined ? { pastasUnicas } : {}),
      ...(repetidasEntreAbas !== undefined ? { repetidasEntreAbas } : {}),
    })),
    pastas,
  };
}
