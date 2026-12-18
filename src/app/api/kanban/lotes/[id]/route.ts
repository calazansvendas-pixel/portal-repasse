import { NextRequest, NextResponse } from "next/server";
import { podeApagarCardComNotas } from "@/lib/auth/cargos";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { conferirExclusao, excluirLote } from "@/lib/server/pastas";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const maxDuration = 60;

const ID_LOTE = /^\d{14}-[a-f0-9]{8}$/;
const naoEncontrada = () => NextResponse.json({ erro: "Importação não encontrada. Ela pode já ter sido excluída." }, { status: 404 });

/** Antes de excluir: os cards com nota que a planilha alcança. */
export async function GET(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req, "importar_planilha");
    if (auth instanceof NextResponse) return auth;
    const comNotas = ID_LOTE.test(params.id) ? await conferirExclusao(getAdminDb(), params.id) : null;
    return comNotas ? NextResponse.json({ comNotas }) : naoEncontrada();
  } catch (error) {
    return respostaDeErro("kanban/lotes/GET", error);
  }
}

/** Desfaz uma planilha importada. `excluir`: os cards com nota a apagar, só para Dono ou Administrador. */
export async function DELETE(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req, "importar_planilha");
    if (auth instanceof NextResponse) return auth;
    // Sem corpo (ou corpo inválido), nenhum card com nota é apagado.
    const corpo = await req.json().catch(() => null);
    // Recusa o pedido inteiro, antes de tocar em qualquer card.
    if (Array.isArray(corpo?.excluir) && corpo.excluir.length && !podeApagarCardComNotas(auth.perfil)) {
      return NextResponse.json({ erro: "Só Dono ou Administrador podem excluir cards com anotações. Nada foi excluído." }, { status: 403 });
    }
    const selecionadas = (Array.isArray(corpo?.excluir) ? corpo.excluir : []).filter(
      (s: { id?: unknown; notas?: unknown }) => typeof s?.id === "string" && typeof s?.notas === "number"
    );
    const resumo = ID_LOTE.test(params.id) ? await excluirLote(getAdminDb(), params.id, auth, selecionadas) : null;
    if (!resumo) return naoEncontrada();
    console.info(`[kanban/lotes] ${params.id} excluído por ${auth.uid}: ${resumo.removidas} removidas, ${resumo.restauradas} restauradas`);
    return NextResponse.json({ resumo });
  } catch (error) {
    return respostaDeErro("kanban/lotes/DELETE", error);
  }
}
