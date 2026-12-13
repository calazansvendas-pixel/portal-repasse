import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { iaConfigurada } from "@/lib/server/ia";
import { processarFila } from "@/lib/server/iaCards";
import { autorizarKanban } from "@/lib/server/kanban";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Prepara um lote pequeno de cards marcados pela importação. A tela chama até acabar. */
export async function POST(req: NextRequest) {
  try {
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(corpo?.ids) ? corpo.ids.filter((x): x is string => typeof x === "string" && /^[a-f0-9]{40}$/.test(x)).slice(0, 6) : [];
    if (!ids.length) return NextResponse.json({ erro: "Nenhuma pasta para preparar." }, { status: 400 });
    if (!iaConfigurada()) return NextResponse.json({ preparadas: 0, repetir: [], limite: false });
    return NextResponse.json(await processarFila(getAdminDb(), ids, auth));
  } catch (error) {
    return respostaDeErro("kanban/ia/POST", error);
  }
}
