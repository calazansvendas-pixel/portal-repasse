import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { temPermissao } from "@/lib/auth/cargos";
import { autenticar } from "@/lib/server/autenticar";
import { respostaDeErro } from "@/lib/server/usuarios";
import { alterarEmpreendimento, excluirEmpreendimento } from "@/lib/server/empreendimentos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };
const naoEncontrado = () => NextResponse.json({ erro: "Empreendimento não encontrado." }, { status: 404 });

async function autorizar(req: NextRequest, id: string) {
  const auth = await autenticar(req);
  if (auth instanceof NextResponse) return auth;
  if (!temPermissao(auth.perfil, "editarParametros")) return NextResponse.json({ erro: 'Exige a permissão "Editar Parâmetros".' }, { status: 403 });
  return /^[A-Za-z0-9_-]{1,500}$/.test(id) ? auth : naoEncontrado();
}

/** Marcar / desmarcar como ativo e trocar a praça padrão. */
export async function PATCH(req: NextRequest, contexto: Contexto) {
  try {
    const params = await contexto.params;
    const auth = await autorizar(req, params.id);
    if (auth instanceof NextResponse) return auth;
    const body = ((await req.json().catch(() => null)) ?? {}) as { ativo?: unknown; praca?: unknown };
    return (await alterarEmpreendimento(getAdminDb(), params.id, body)) ? NextResponse.json({ ok: true }) : naoEncontrado();
  } catch (error) {
    return respostaDeErro("empreendimentos/[id]/PATCH", error);
  }
}

export async function DELETE(req: NextRequest, contexto: Contexto) {
  try {
    const params = await contexto.params;
    const auth = await autorizar(req, params.id);
    if (auth instanceof NextResponse) return auth;
    return (await excluirEmpreendimento(getAdminDb(), params.id)) ? NextResponse.json({ ok: true }) : naoEncontrado();
  } catch (error) {
    return respostaDeErro("empreendimentos/[id]/DELETE", error);
  }
}
