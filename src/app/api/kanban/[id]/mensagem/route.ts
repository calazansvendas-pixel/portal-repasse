import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLECAO_PASTAS, distribuir, mensagemDaPasta, resumoDaLinhaDoTempo, type PastaOperacional } from "@/lib/kanban/pastas";
import { DOC_PARAMETROS, lerParametros } from "@/lib/parametros";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { gerarComIA } from "@/lib/server/ia";
import { autorizarKanban } from "@/lib/server/kanban";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

/** Mensagem e resumo gerados pela IA (ou pelas regras, se ela não responder). Só grava os documentos que ela apontar. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const corpo = (await req.json().catch(() => null)) as { modo?: unknown; falouPorTelefone?: unknown } | null;
    const db = getAdminDb();
    const snap = await db.collection(COLECAO_PASTAS).doc(params.id).get();
    if (!snap.exists) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const pasta = { ...(snap.data() as PastaOperacional), id: snap.id };
    const [regras, empreendimentos, parametros] = await Promise.all([
      listarRegras(db),
      listarEmpreendimentos(db),
      db.collection("configuracoes").doc(DOC_PARAMETROS).get(),
    ]);
    const { regra } = distribuir(pasta, regras, empreendimentos);
    const falou = corpo?.falouPorTelefone === true;
    const reserva = {
      mensagem: mensagemDaPasta(regra, pasta, {
        modo: typeof corpo?.modo === "string" ? corpo.modo : undefined,
        falouPorTelefone: falou,
        parametros: lerParametros(parametros.data()),
      }),
      resumo: resumoDaLinhaDoTempo(pasta.historicoImportacoes),
    };
    const texto = await gerarComIA(pasta, regra, falou, reserva);
    if (texto.documentos?.length) await snap.ref.update({ documentosExtras: FieldValue.arrayUnion(...texto.documentos) });
    return NextResponse.json(texto);
  } catch (error) {
    return respostaDeErro("kanban/mensagem", error);
  }
}
