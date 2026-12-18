import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { concluirAcao, reabrirAcao } from "@/lib/server/operacao";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const naoEncontrada = () => NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });

/** Marca a ação da pasta como feita. */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return naoEncontrada();
    const corpo = (await req.json().catch(() => null)) as { resumo?: unknown } | null;
    const resumo = typeof corpo?.resumo === "string" ? corpo.resumo.trim().slice(0, 140) : "";
    const feito = await concluirAcao(getAdminDb(), params.id, resumo, auth);
    if (feito === "nao_existe") return naoEncontrada();
    return feito === "ok" ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Esta ação já estava concluída." }, { status: 409 });
  } catch (error) {
    return respostaDeErro("kanban/concluir/POST", error);
  }
}

/** Reabre a pasta para a fila. */
export async function DELETE(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return naoEncontrada();
    return (await reabrirAcao(getAdminDb(), params.id, auth))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ erro: "Esta pasta não está concluída." }, { status: 409 });
  } catch (error) {
    return respostaDeErro("kanban/concluir/DELETE", error);
  }
}
