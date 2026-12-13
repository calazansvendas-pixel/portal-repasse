import { NextRequest, NextResponse } from "next/server";
import { ehDonoOuAdministrador } from "@/lib/auth/cargos";
import { getAdminDb } from "@/lib/firebase/admin";
import { lerFeriado } from "@/lib/kanban/feriados";
import { autenticar, type Autenticado } from "@/lib/server/autenticar";
import { adicionarFeriado, lerFeriados, removerFeriado } from "@/lib/server/feriados";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function autorizar(req: NextRequest): Promise<Autenticado | NextResponse> {
  const auth = await autenticar(req);
  if (auth instanceof NextResponse) return auth;
  if (!ehDonoOuAdministrador(auth.perfil)) return NextResponse.json({ erro: "Só Dono ou Administrador cuidam dos feriados." }, { status: 403 });
  return auth;
}

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status });

export async function GET(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    return NextResponse.json({ feriados: await lerFeriados(getAdminDb()) });
  } catch (error) {
    return respostaDeErro("admin/feriados/GET", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const feriado = lerFeriado(await req.json().catch(() => null));
    if (!feriado) return erro("Informe uma data válida, o nome do feriado e uma praça da lista.", 400);
    const feriados = await adicionarFeriado(getAdminDb(), feriado, auth.nome ?? auth.uid);
    return feriados ? NextResponse.json({ feriados }) : erro("Essa data já está na lista para essa abrangência.", 409);
  } catch (error) {
    return respostaDeErro("admin/feriados/POST", error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = await req.json().catch(() => null);
    const feriados = await removerFeriado(getAdminDb(), String(corpo?.data ?? ""), auth.nome ?? auth.uid, String(corpo?.abrangencia || "TODAS"));
    return feriados ? NextResponse.json({ feriados }) : erro("Essa data não está na lista.", 404);
  } catch (error) {
    return respostaDeErro("admin/feriados/DELETE", error);
  }
}
