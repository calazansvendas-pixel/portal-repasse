import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { temPermissao } from "@/lib/auth/cargos";
import { autenticar } from "@/lib/server/autenticar";
import { respostaDeErro } from "@/lib/server/usuarios";
import { adicionarEmpreendimento, comVinculos, listarEmpreendimentos } from "@/lib/server/empreendimentos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Qualquer usuário ativo lê (alimenta os seletores); só "Editar Parâmetros" altera. */
export async function GET(req: NextRequest) {
  try {
    const auth = await autenticar(req);
    if (auth instanceof NextResponse) return auth;
    const db = getAdminDb();
    const podeEditar = temPermissao(auth.perfil, "editarParametros");
    const lista = await listarEmpreendimentos(db);
    const comUso = podeEditar && req.nextUrl.searchParams.get("vinculos") === "1";
    return NextResponse.json({ empreendimentos: comUso ? await comVinculos(db, lista) : lista, podeEditar });
  } catch (error) {
    return respostaDeErro("empreendimentos/GET", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await autenticar(req);
    if (auth instanceof NextResponse) return auth;
    if (!temPermissao(auth.perfil, "editarParametros")) return NextResponse.json({ erro: 'Exige a permissão "Editar Parâmetros".' }, { status: 403 });
    const body = ((await req.json().catch(() => null)) ?? {}) as { nome?: unknown; praca?: unknown };
    const resultado = await adicionarEmpreendimento(getAdminDb(), body.nome, body.praca, auth.nome ?? "");
    if (typeof resultado === "string") return NextResponse.json({ erro: resultado }, { status: 400 });
    return NextResponse.json({ empreendimento: resultado });
  } catch (error) {
    return respostaDeErro("empreendimentos/POST", error);
  }
}
