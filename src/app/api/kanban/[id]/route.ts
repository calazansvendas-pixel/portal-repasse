import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { etapaDoCatalogo } from "@/lib/etapas/catalogo";
import { garantirEtapa } from "@/lib/server/etapas";
import { autorizarKanban } from "@/lib/server/kanban";
import { marcarChecklist, marcarDocumento } from "@/lib/server/pastas";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

/** Grava os passos de uma etapa ou a baixa de um documento. */
export async function PATCH(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as { etapa?: unknown; marcados?: unknown; documento?: unknown; marcado?: unknown } | null;
    if (typeof corpo?.documento === "string" && typeof corpo.marcado === "boolean" && /^[a-f0-9]{40}$/.test(params.id)) {
      return (await marcarDocumento(getAdminDb(), params.id, corpo.documento, corpo.marcado, auth))
        ? NextResponse.json({ ok: true })
        : NextResponse.json({ erro: "Documento não encontrado nesta pasta." }, { status: 404 });
    }
    if (typeof corpo?.etapa === "string") await garantirEtapa(getAdminDb(), corpo.etapa);
    const etapa = typeof corpo?.etapa === "string" ? etapaDoCatalogo(corpo.etapa) : undefined;
    if (!etapa || !Array.isArray(corpo?.marcados) || !/^[a-f0-9]{40}$/.test(params.id)) {
      return NextResponse.json({ erro: "Checklist inválido." }, { status: 400 });
    }
    const marcados = etapa.passos.filter((p) => (corpo.marcados as unknown[]).includes(p));
    return (await marcarChecklist(getAdminDb(), params.id, etapa.codigo, marcados, auth))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
  } catch (error) {
    return respostaDeErro("kanban/PATCH", error);
  }
}
