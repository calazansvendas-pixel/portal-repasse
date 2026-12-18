import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { autorizarKanban } from "@/lib/server/kanban";
import { adicionarItem, removerItem } from "@/lib/server/pastas";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const naoEncontrado = () => NextResponse.json({ erro: "Item não encontrado nesta pasta." }, { status: 404 });

/** Acrescenta um item ao checklist só deste card. */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as { texto?: unknown } | null;
    const texto = typeof corpo?.texto === "string" ? corpo.texto.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (!/[\p{L}\d]/u.test(texto)) return NextResponse.json({ erro: "Escreva o item antes de adicionar." }, { status: 400 });
    if (!/^[a-f0-9]{40}$/.test(params.id)) return naoEncontrado();
    const feito = await adicionarItem(getAdminDb(), params.id, texto, auth);
    if (feito === "repetido") return NextResponse.json({ erro: "Este item já está no checklist." }, { status: 409 });
    return feito === "ok" ? NextResponse.json({ ok: true }) : naoEncontrado();
  } catch (error) {
    return respostaDeErro("kanban/itens/POST", error);
  }
}

/** Retira um item adicionado à mão. */
export async function DELETE(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as { item?: unknown } | null;
    return typeof corpo?.item === "string" && /^[a-f0-9]{40}$/.test(params.id) && (await removerItem(getAdminDb(), params.id, corpo.item, auth))
      ? NextResponse.json({ ok: true })
      : naoEncontrado();
  } catch (error) {
    return respostaDeErro("kanban/itens/DELETE", error);
  }
}
