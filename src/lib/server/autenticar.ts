import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { contaLiberada } from "@/lib/auth/cargos";
import type { Role, UserProfile } from "@/lib/types";

export interface Autenticado {
  uid: string;
  role: Role;
  nome: string | null;
  /** Perfil completo (cargo, permissões) para as rotas que checam permissões individuais. */
  perfil: UserProfile;
}

/** Valida o Bearer token e carrega o perfil; devolve a resposta de erro pronta quando falha. */
export async function autenticar(req: NextRequest): Promise<Autenticado | NextResponse> {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });

  const decoded = await getAdminAuth().verifyIdToken(token).catch(() => null);
  if (!decoded) return NextResponse.json({ erro: "Sessão inválida ou expirada." }, { status: 401 });

  const userSnap = await getAdminDb().collection("users").doc(decoded.uid).get();
  const perfil = userSnap.data() as Omit<UserProfile, "uid"> | undefined;
  // Mesmo critério da tela: `ativo === true` e status "ativo" (perfil antigo sem status segue valendo).
  if (!perfil?.role || !contaLiberada(perfil, decoded)) {
    return NextResponse.json({ erro: "Usuário sem perfil ativo." }, { status: 403 });
  }
  return { uid: decoded.uid, role: perfil.role, nome: perfil.nome ?? null, perfil: { ...perfil, uid: decoded.uid } };
}
