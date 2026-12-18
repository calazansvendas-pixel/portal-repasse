import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { ID_DE_ALERTA } from "@/lib/kanban/loteVolume";
import { autorizarKanban } from "@/lib/server/kanban";
import { aguardarLote, retomarLote } from "@/lib/server/lotesVolume";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const naoEncontrado = () => NextResponse.json({ erro: "Este lote não está mais acima do limite. Atualize a página." }, { status: 404 });

/** Registra a cobrança do lote e tira o card da fila ativa. */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!ID_DE_ALERTA.test(params.id)) return naoEncontrado();
    const corpo = (await req.json().catch(() => null)) as { motivo?: unknown } | null;
    const motivo = typeof corpo?.motivo === "string" ? corpo.motivo.trim().slice(0, 140) : "";
    const feito = await aguardarLote(getAdminDb(), params.id, motivo, auth);
    if (feito === "nao_existe") return naoEncontrado();
    return feito === "ok" ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Este lote já está aguardando." }, { status: 409 });
  } catch (error) {
    return respostaDeErro("kanban/alertas/aguardando/POST", error);
  }
}

/** Traz o card de volta à fila antes do prazo. */
export async function DELETE(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!ID_DE_ALERTA.test(params.id)) return naoEncontrado();
    return (await retomarLote(getAdminDb(), params.id, auth))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ erro: "Este lote não está aguardando." }, { status: 409 });
  } catch (error) {
    return respostaDeErro("kanban/alertas/aguardando/DELETE", error);
  }
}
