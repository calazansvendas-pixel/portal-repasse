// Log de auditoria do Kanban. Só o servidor grava, e só com `create`: nenhum evento é editado ou
// apagado, nem quando um lote de importação é excluído. Falha no log nunca derruba a operação.
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { distribuir, type PastaOperacional } from "@/lib/kanban/pastas";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { normalize } from "@/lib/utils/texto";

export const COLECAO_EVENTOS = "eventos_auditoria";

export type TipoEvento =
  | "IMPORTACAO_CRIADA"
  | "IMPORTACAO_ATUALIZADA"
  | "ETAPA_ALTERADA"
  | "CHECKLIST_MARCADO"
  | "CHECKLIST_DESMARCADO"
  | "MENSAGEM_GERADA"
  | "MENSAGEM_COPIADA"
  | "MENSAGEM_ENVIADA"
  | "LOTE_EXCLUIDO"
  | "NOTA_ADICIONADA"
  | "ITEM_ADICIONADO"
  | "ITEM_REMOVIDO"
  | "ALERTA_DIAS"
  | "STATUS_AGUARDANDO"
  | "RETORNO_FILA_ATIVA"
  | "ACAO_CONCLUIDA"
  | "ACAO_REABERTA";

export type Autor = { uid: string; nome: string | null };

export interface EventoPendente {
  tipo: TipoEvento;
  /** A pasta no instante do evento. */
  pasta: PastaOperacional;
  /** Como ela estava antes, quando a troca de etapa pode ter trocado a responsável. */
  antes?: PastaOperacional;
  detalhes: Record<string, string | number | boolean | null>;
}

type Dono = { uid: string | null; nome: string | null; praca: string };

/** Quem é a dona de uma pasta pelas regras de agora. O resultado é copiado para o evento. */
async function calculadoraDeDonos(db: Firestore) {
  const [regras, empreendimentos] = await Promise.all([listarRegras(db), listarEmpreendimentos(db)]);
  let usuarios: Promise<{ uid: string; nome: string }[]> | null = null;
  const ativos = () =>
    (usuarios ??= db
      .collection("users")
      .get()
      .then((s) => s.docs.filter((d) => d.data().ativo === true).map((d) => ({ uid: d.id, nome: String(d.data().nome ?? "") }))));

  return async (pasta: PastaOperacional): Promise<Dono> => {
    const { regra, praca, responsavel } = distribuir(pasta, regras, empreendimentos);
    if (regra.colaboradorId) return { uid: regra.colaboradorId, nome: regra.colaboradorNome || null, praca };
    if (!responsavel) return { uid: null, nome: null, praca };
    // A política indica só o primeiro nome: vale a conta se houver exatamente uma com ele.
    const iguais = (await ativos()).filter((u) => normalize(u.nome).split(" ")[0] === normalize(responsavel));
    return iguais.length === 1 ? { uid: iguais[0].uid, nome: iguais[0].nome, praca } : { uid: null, nome: responsavel, praca };
  };
}

export async function registrarEventos(db: Firestore, autor: Autor, eventos: EventoPendente[]): Promise<void> {
  if (!eventos.length) return;
  try {
    // Se a responsável não puder ser calculada, o evento é gravado assim mesmo, sem ela.
    const donoDe = await calculadoraDeDonos(db).catch((e) => {
      console.error("[auditoria] responsável não calculada:", e);
      return null;
    });
    const dono = async (p: PastaOperacional): Promise<Dono> => {
      try {
        if (donoDe) return await donoDe(p);
      } catch (e) {
        console.error(`[auditoria] responsável da pasta ${p.id} não calculada:`, e);
      }
      return { uid: null, nome: null, praca: p.praca ?? "" };
    };

    const colecao = db.collection(COLECAO_EVENTOS);
    for (let i = 0; i < eventos.length; i += 400) {
      const lote = db.batch();
      for (const { tipo, pasta, antes, detalhes } of eventos.slice(i, i + 400)) {
        const atual = await dono(pasta);
        const anterior = antes ? await dono(antes) : null;
        lote.create(colecao.doc(), {
          tipoEvento: tipo,
          pastaId: pasta.id,
          numeroPasta: pasta.numero ?? "",
          cliente: pasta.cliente ?? "",
          empreendimento: pasta.empreendimento ?? "",
          praca: atual.praca,
          etapaCodigo: pasta.etapa,
          autorUid: autor.uid,
          autorNome: autor.nome ?? "",
          responsavelUid: atual.uid,
          responsavelNome: atual.nome,
          detalhes: anterior ? { ...detalhes, responsavelAnteriorUid: anterior.uid, responsavelAnteriorNome: anterior.nome } : detalhes,
          criadoEm: FieldValue.serverTimestamp(),
        });
      }
      await lote.commit();
    }
  } catch (e) {
    console.error(`[auditoria] ${eventos.length} evento(s) não gravados (${eventos[0].tipo}):`, e);
  }
}
