import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { adicionarNota } from "@/lib/server/operacao";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

/** Acrescenta uma nota. Não existe rota para editar nem apagar. */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as { texto?: unknown } | null;
    const texto = typeof corpo?.texto === "string" ? corpo.texto.trim().slice(0, 1000) : "";
    if (!texto) return NextResponse.json({ erro: "Escreva a nota antes de adicionar." }, { status: 400 });
    return /^[a-f0-9]{40}$/.test(params.id) && (await adicionarNota(getAdminDb(), params.id, texto, auth))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
  } catch (error) {
    return respostaDeErro("kanban/notas/POST", error);
  }
}
