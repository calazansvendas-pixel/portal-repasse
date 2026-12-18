import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { colocarEmAguardando, retomarPasta } from "@/lib/server/operacao";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const naoEncontrada = () => NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });

/** Conclui a ação e tira a pasta da fila ativa. */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return naoEncontrada();
    const corpo = (await req.json().catch(() => null)) as { motivo?: unknown } | null;
    const motivo = typeof corpo?.motivo === "string" ? corpo.motivo.trim().slice(0, 140) : "";
    const feito = await colocarEmAguardando(getAdminDb(), params.id, motivo, auth);
    if (feito === "nao_existe") return naoEncontrada();
    return feito === "ok" ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Esta pasta já está aguardando." }, { status: 409 });
  } catch (error) {
    return respostaDeErro("kanban/aguardando/POST", error);
  }
}

/** Traz a pasta de volta à fila antes do prazo. */
export async function DELETE(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return naoEncontrada();
    return (await retomarPasta(getAdminDb(), params.id, auth))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ erro: "Esta pasta não está aguardando." }, { status: 409 });
  } catch (error) {
    return respostaDeErro("kanban/aguardando/DELETE", error);
  }
}
