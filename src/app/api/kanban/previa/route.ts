import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban, lerPlanilhaEnviada } from "@/lib/server/kanban";
import { conferirImportacao, etapasNovas } from "@/lib/server/pastas";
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
    const db = getAdminDb();
    const [itens, novas] = await Promise.all([conferirImportacao(db, pedido.linhas), etapasNovas(db, pedido.linhas)]);
    return NextResponse.json({ itens, etapasNovas: novas.map((n) => `${n.codigo} - ${n.nome}`) });
  } catch (error) {
    return respostaDeErro("kanban/previa/POST", error);
  }
}
