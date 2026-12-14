import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { CARGOS_CADASTRO } from "@/lib/auth/cargos";
import { COLECAO_PRIVADA, respostaDeErro } from "@/lib/server/usuarios";
import { registrarTentativaDeCadastro } from "@/lib/server/limiteCadastro";
import { LIMITE_DO_CORPO, lerPedidoDeCadastro } from "@/lib/utils/cadastro";

export const runtime = "nodejs";

const ERROS_AUTH: Record<string, string> = {
  "auth/email-already-exists": "Já existe uma conta com este e-mail.",
  "auth/invalid-email": "E-mail inválido.",
  "auth/invalid-password": "A senha precisa ter pelo menos 6 caracteres.",
};

/**
 * "Criar conta" (rota pública). Todo cadastro nasce `pendente`, com `ativo: false` e SEM `role`:
 * não enxerga nada até um administrador aprovar. O que a pessoa envia de cargo é só a pretensão —
 * nenhum campo de acesso é lido do corpo da requisição.
 */
export async function POST(req: NextRequest) {
  try {
    const texto = await req.text();
    if (texto.length > LIMITE_DO_CORPO) return NextResponse.json({ erro: "Cadastro inválido." }, { status: 413 });
    let corpo: unknown = null;
    try {
      corpo = JSON.parse(texto);
    } catch {
      // cai na validação abaixo
    }
    const pedido = lerPedidoDeCadastro(corpo, CARGOS_CADASTRO.map((c) => c.id));
    if (typeof pedido === "string") return NextResponse.json({ erro: pedido }, { status: 400 });
    const { dados, email, senha, cargo } = pedido;

    // Na Vercel o cabeçalho é escrito pela plataforma, não pelo navegador.
    const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "desconhecido";
    if (!(await registrarTentativaDeCadastro(getAdminDb(), ip))) {
      return NextResponse.json({ erro: "Muitas tentativas de cadastro. Tente de novo em uma hora." }, { status: 429 });
    }

    const auth = getAdminAuth();
    let uid: string;
    try {
      uid = (await auth.createUser({ email, password: senha, displayName: dados.nome })).uid;
    } catch (err) {
      const mensagem = ERROS_AUTH[(err as { code?: string }).code ?? ""];
      if (mensagem) return NextResponse.json({ erro: mensagem }, { status: 400 });
      throw err;
    }

    try {
      const db = getAdminDb();
      const { nome, imobiliaria, ...privado } = dados;
      const lote = db.batch();
      lote.create(db.collection("users").doc(uid), {
        nome,
        email,
        imobiliaria,
        cargoPretendido: cargo,
        status: "pendente",
        ativo: false,
        criadoEm: new Date().toISOString(),
      });
      lote.set(db.collection(COLECAO_PRIVADA).doc(uid), privado);
      await lote.commit();
    } catch (err) {
      // Sem perfil a conta ficaria "invisível" no painel: desfaz o login criado.
      await auth.deleteUser(uid).catch(() => {});
      throw err;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return respostaDeErro("cadastro", error);
  }
}
