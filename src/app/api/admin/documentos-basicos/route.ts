import { NextRequest, NextResponse } from "next/server";
import { ehDonoOuAdministrador } from "@/lib/auth/cargos";
import { getAdminDb } from "@/lib/firebase/admin";
import { lerDocumentosBasicos } from "@/lib/kanban/documentos";
import { autenticar, type Autenticado } from "@/lib/server/autenticar";
import { iniciarDocumentosBasicos, salvarDocumentosBasicos } from "@/lib/server/documentosBasicos";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function autorizar(req: NextRequest): Promise<Autenticado | NextResponse> {
  const auth = await autenticar(req);
  if (auth instanceof NextResponse) return auth;
  if (!ehDonoOuAdministrador(auth.perfil)) return NextResponse.json({ erro: "Só Dono ou Administrador editam os documentos básicos." }, { status: 403 });
  return auth;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    return NextResponse.json(await iniciarDocumentosBasicos(getAdminDb()));
  } catch (error) {
    return respostaDeErro("admin/documentos-basicos/GET", error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as { itens?: unknown; versao?: unknown } | null;
    const itens = lerDocumentosBasicos(corpo?.itens);
    if (typeof itens === "string") return NextResponse.json({ erro: itens }, { status: 400 });
    const salvo = await salvarDocumentosBasicos(getAdminDb(), itens, typeof corpo?.versao === "string" ? corpo.versao : "", auth);
    if ("conflito" in salvo) {
      return NextResponse.json({ erro: `${salvo.porNome || "Outra pessoa"} alterou a lista depois que você abriu esta tela. Nada foi salvo.`, conflito: true }, { status: 409 });
    }
    return NextResponse.json(salvo);
  } catch (error) {
    return respostaDeErro("admin/documentos-basicos/PUT", error);
  }
}
