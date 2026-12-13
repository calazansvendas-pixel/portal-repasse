import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { excluirLote } from "@/lib/server/pastas";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Desfaz uma planilha importada. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await autorizarKanban(req, "importar_planilha");
    if (auth instanceof NextResponse) return auth;
    const resumo = /^\d{14}-[a-f0-9]{8}$/.test(params.id) ? await excluirLote(getAdminDb(), params.id) : null;
    if (!resumo) return NextResponse.json({ erro: "Importação não encontrada. Ela pode já ter sido excluída." }, { status: 404 });
    console.info(`[kanban/lotes] ${params.id} excluído por ${auth.uid}: ${resumo.removidas} removidas, ${resumo.restauradas} restauradas`);
    return NextResponse.json({ resumo });
  } catch (error) {
    return respostaDeErro("kanban/lotes/DELETE", error);
  }
}
