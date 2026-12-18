import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { ID_DE_ALERTA } from "@/lib/kanban/loteVolume";
import { gerarParaLote } from "@/lib/server/iaCards";
import { autorizarKanban } from "@/lib/server/kanban";
import { carregarAlerta, registrarNoLote } from "@/lib/server/lotesVolume";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const naoEncontrado = () => NextResponse.json({ erro: "Este lote não está mais acima do limite. Atualize a página." }, { status: 404 });

/** Mensagem consolidada do lote, pela IA (ou pelas regras, se ela não responder). */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!ID_DE_ALERTA.test(params.id)) return naoEncontrado();
    const db = getAdminDb();
    const alerta = await carregarAlerta(db, params.id);
    if (!alerta) return naoEncontrado();
    const texto = await gerarParaLote(db, alerta);
    await registrarNoLote(db, alerta, auth, "MENSAGEM_GERADA", { origem: texto.origem });
    return NextResponse.json(texto);
  } catch (error) {
    return respostaDeErro("kanban/alertas/mensagem", error);
  }
}

/** A tela avisa que a mensagem foi copiada. Só grava o evento. */
export async function PUT(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!ID_DE_ALERTA.test(params.id)) return naoEncontrado();
    const corpo = (await req.json().catch(() => null)) as { origem?: unknown } | null;
    const db = getAdminDb();
    const alerta = await carregarAlerta(db, params.id);
    if (!alerta) return naoEncontrado();
    await registrarNoLote(db, alerta, auth, "MENSAGEM_COPIADA", { origem: corpo?.origem === "ia" ? "ia" : "regras" });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return respostaDeErro("kanban/alertas/mensagem/PUT", error);
  }
}
