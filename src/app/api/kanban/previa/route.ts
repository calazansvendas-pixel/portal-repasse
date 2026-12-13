import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban, lerPlanilhaEnviada } from "@/lib/server/kanban";
import { conferirImportacao } from "@/lib/server/pastas";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Diz o que a importação faria, sem gravar nada. */
export async function POST(req: NextRequest) {
  try {
    const auth = await autorizarKanban(req, "importar_planilha");
    if (auth instanceof NextResponse) return auth;
    const pedido = await lerPlanilhaEnviada(req);
    if (pedido instanceof NextResponse) return pedido;
    return NextResponse.json({ itens: await conferirImportacao(getAdminDb(), pedido.linhas) });
  } catch (error) {
    return respostaDeErro("kanban/previa/POST", error);
  }
}
