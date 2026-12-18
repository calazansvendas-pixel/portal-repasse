import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { montarRelatorio } from "@/lib/server/relatorios";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dados do relatório comparativo entre abas e lotes. Só lê. */
export async function GET(req: NextRequest) {
  try {
    const auth = await autorizarKanban(req, "relatorios");
    if (auth instanceof NextResponse) return auth;
    return NextResponse.json(await montarRelatorio(getAdminDb()));
  } catch (error) {
    return respostaDeErro("relatorios/GET", error);
  }
}
