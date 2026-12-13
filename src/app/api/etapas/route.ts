import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { rotuloDoPerfil, statusDoPerfil } from "@/lib/auth/cargos";
import { temMenu } from "@/lib/auth/menus";
import { chaveNome, lerDadosRegra } from "@/lib/etapas/regras";
import { PRACAS_OFICIAIS } from "@/lib/pracas";
import { autenticar, type Autenticado } from "@/lib/server/autenticar";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras, removerExcecao, salvarRegra } from "@/lib/server/etapas";
import { sugerirRegra } from "@/lib/server/ia";
import { lerUsuarios, respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Quem tem o menu "Painel das 26 Etapas": administração, gerência e coordenação. */
async function autorizar(req: NextRequest): Promise<Autenticado | NextResponse> {
  const auth = await autenticar(req);
  if (auth instanceof NextResponse) return auth;
  if (!temMenu(auth.perfil, "painel_etapas")) return NextResponse.json({ erro: "Seu perfil não acessa o Painel das 26 Etapas." }, { status: 403 });
  return auth;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const db = getAdminDb();
    const [regras, usuarios, empreendimentos] = await Promise.all([listarRegras(db), lerUsuarios(), listarEmpreendimentos(db)]);
    const ativos = usuarios.filter((u) => u.ativo === true && statusDoPerfil(u) === "ativo");
    const pracas = new Map<string, string>();
    for (const nome of [...PRACAS_OFICIAIS, ...empreendimentos.map((e) => e.praca), ...ativos.flatMap((u) => u.pracasAtuacao ?? [])]) {
      const chave = chaveNome(nome ?? "");
      if (chave && !pracas.has(chave)) pracas.set(chave, nome.trim());
    }
    return NextResponse.json({
      regras,
      // Só o necessário para os seletores: nada de dados pessoais.
      colaboradores: ativos
        .map((u) => ({ uid: u.uid, nome: u.nome, cargo: rotuloDoPerfil(u) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      pracas: [...pracas.values()],
    });
  } catch (error) {
    return respostaDeErro("etapas/GET", error);
  }
}

/** Gera (sem gravar) a sugestão da IA a partir da regra do gestor que está na tela. */
export async function POST(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const dados = lerDadosRegra(await req.json().catch(() => null));
    if (typeof dados === "string") return NextResponse.json({ erro: dados }, { status: 400 });
    if (!dados.acao) return NextResponse.json({ erro: "Escreva primeiro a Regra do Gestor." }, { status: 400 });
    const sugestao = await sugerirRegra(dados);
    if ("erro" in sugestao) return NextResponse.json({ erro: sugestao.erro }, { status: sugestao.status });
    return NextResponse.json(sugestao);
  } catch (error) {
    return respostaDeErro("etapas/POST", error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const corpo = (await req.json().catch(() => null)) as {
      regra?: unknown;
      idOriginal?: unknown;
      ultimaAlteracaoEmEsperada?: unknown;
    } | null;
    const versao = corpo?.ultimaAlteracaoEmEsperada;
    // Obrigatório (null = card nunca salvo): sem ele não há como saber se alguém salvou antes.
    if (versao !== null && typeof versao !== "string") {
      return NextResponse.json({ erro: "Esta tela está desatualizada. Atualize a página antes de salvar." }, { status: 400 });
    }
    const dados = lerDadosRegra(corpo?.regra);
    if (typeof dados === "string") return NextResponse.json({ erro: dados }, { status: 400 });
    if (dados.colaboradorId) {
      const pessoa = (await lerUsuarios()).find((u) => u.uid === dados.colaboradorId && u.ativo === true && statusDoPerfil(u) === "ativo");
      if (!pessoa) return NextResponse.json({ erro: "O colaborador escolhido não está ativo." }, { status: 400 });
      dados.colaboradorNome = pessoa.nome;
    }
    const idOriginal = typeof corpo?.idOriginal === "string" && !corpo.idOriginal.includes("/") ? corpo.idOriginal : dados.codigo;
    const resultado = await salvarRegra(getAdminDb(), dados, idOriginal, versao, auth);
    if ("erro" in resultado) {
      return NextResponse.json({ erro: resultado.erro, conflito: resultado.conflito }, { status: resultado.status });
    }
    return NextResponse.json({ regra: resultado });
  } catch (error) {
    return respostaDeErro("etapas/PUT", error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await autorizar(req);
    if (auth instanceof NextResponse) return auth;
    const falha = await removerExcecao(getAdminDb(), req.nextUrl.searchParams.get("id") ?? "", auth);
    if (falha) return NextResponse.json({ erro: falha.erro }, { status: falha.status });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return respostaDeErro("etapas/DELETE", error);
  }
}
