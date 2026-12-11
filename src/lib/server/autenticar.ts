import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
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
  // Mesmo rigor do firestore.rules: só `ativo === true` passa (campo ausente ou false = sem acesso).
  if (!perfil?.role || perfil.ativo !== true) {
    return NextResponse.json({ erro: "Usuário sem perfil ativo." }, { status: 403 });
  }
  return { uid: decoded.uid, role: perfil.role, nome: perfil.nome ?? null, perfil: { ...perfil, uid: decoded.uid } };
}
