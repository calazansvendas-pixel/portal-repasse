// O que fazer com cada resposta da escuta do próprio perfil. Módulo puro (tela e testes).
import type { UserProfile } from "@/lib/types";

/** O perfil guarda de quem ele é: enquanto não for do usuário atual, ainda está carregando. */
export type PerfilLido = { uid: string; profile: UserProfile | null } | null;

export function aoReceberPerfil(anterior: PerfilLido, uid: string, resposta: { existe: boolean; doCache: boolean; dados?: object }): PerfilLido {
  if (!resposta.existe) {
    // Sem sinal, o cache responde "não existe" sem saber. Só o servidor pode dizer que não há perfil.
    return resposta.doCache ? anterior : { uid, profile: null };
  }
  const novo = { uid, profile: { uid, ...resposta.dados } as UserProfile };
  // Só mudança de origem (cache → servidor) não redesenha a tela.
  return JSON.stringify(novo) === JSON.stringify(anterior) ? anterior : novo;
}

/** Falha de conexão mantém o último perfil; acesso negado pelas regras, não. */
export function aoFalharPerfil(anterior: PerfilLido, uid: string, codigo: string): PerfilLido {
  return codigo !== "permission-denied" && anterior?.uid === uid && anterior.profile ? anterior : { uid, profile: null };
}
