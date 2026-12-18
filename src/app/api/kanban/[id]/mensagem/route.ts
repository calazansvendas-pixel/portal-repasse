import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { modosDaEtapa } from "@/lib/etapas/mensagens";
import { COLECAO_PASTAS, type PastaOperacional } from "@/lib/kanban/pastas";
import { registrarEventos } from "@/lib/server/auditoria";
import { carregarContexto, gerarParaCard, type OpcoesDeGeracao } from "@/lib/server/iaCards";
import { autorizarKanban } from "@/lib/server/kanban";
import { listarMensagensEnviadas } from "@/lib/server/mensagensEnviadas";
import { guardarMensagemCopiada, registrarMensagemEnviada } from "@/lib/server/operacao";
import { respostaDeErro } from "@/lib/server/usuarios";
import { LIMITE_MENSAGEM } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mensagem, orientação e itens gerados pela IA (ou pelas regras, se ela não responder), gravados no card. */
export async function POST(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const corpo = (await req.json().catch(() => null)) as { modo?: unknown; falouPorTelefone?: unknown; forcar?: unknown; checklist?: OpcoesDeGeracao["tela"] } | null;
    const db = getAdminDb();
    const snap = await db.collection(COLECAO_PASTAS).doc(params.id).get();
    if (!snap.exists) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const pasta = { ...(snap.data() as PastaOperacional), id: snap.id };
    const modo = modosDaEtapa(pasta.etapa).find((m) => m.id === corpo?.modo)?.id;
    const falouPorTelefone = corpo?.falouPorTelefone === true;
    const texto = await gerarParaCard(db, pasta, await carregarContexto(db), { modo, falouPorTelefone, tela: corpo?.checklist, forcar: corpo?.forcar === true });
    if (!texto.reutilizada) {
      await registrarEventos(db, auth, [{ tipo: "MENSAGEM_GERADA", pasta, detalhes: { modo: modo ?? null, origem: texto.origem, falouPorTelefone } }]);
    }
    return NextResponse.json(texto);
  } catch (error) {
    return respostaDeErro("kanban/mensagem", error);
  }
}

/** O histórico de envios da pasta, lido só quando alguém abre o acordeão. */
export async function GET(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const envios = await listarMensagensEnviadas(getAdminDb(), params.id);
    return envios ? NextResponse.json({ envios }) : NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
  } catch (error) {
    return respostaDeErro("kanban/mensagem/GET", error);
  }
}

/** A tela avisa que a mensagem foi copiada: grava o evento e, no card, o texto copiado. */
export async function PUT(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const corpo = (await req.json().catch(() => null)) as { modo?: unknown; falouPorTelefone?: unknown; origem?: unknown; texto?: unknown } | null;
    const db = getAdminDb();
    const snap = await db.collection(COLECAO_PASTAS).doc(params.id).get();
    if (!snap.exists) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const pasta = { ...(snap.data() as PastaOperacional), id: snap.id };
    await guardarMensagemCopiada(db, pasta, typeof corpo?.texto === "string" ? corpo.texto.slice(0, LIMITE_MENSAGEM) : "", auth);
    await registrarEventos(db, auth, [
      {
        tipo: "MENSAGEM_COPIADA",
        pasta,
        detalhes: {
          modo: typeof corpo?.modo === "string" ? corpo.modo.slice(0, 40) : null,
          origem: corpo?.origem === "ia" ? "ia" : "regras",
          falouPorTelefone: corpo?.falouPorTelefone === true,
        },
      },
    ]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return respostaDeErro("kanban/mensagem/PUT", error);
  }
}

/** "Mensagem Enviada": registra o texto exato no histórico da pasta e na auditoria. */
export async function PATCH(req: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  try {
    const params = await contexto.params;
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    if (!/^[a-f0-9]{40}$/.test(params.id)) return NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
    const corpo = (await req.json().catch(() => null)) as { texto?: unknown } | null;
    const texto = typeof corpo?.texto === "string" ? corpo.texto : "";
    if (!texto.trim()) return NextResponse.json({ erro: "A mensagem está vazia." }, { status: 400 });
    if (texto.length > LIMITE_MENSAGEM) return NextResponse.json({ erro: `A mensagem passa de ${LIMITE_MENSAGEM} caracteres.` }, { status: 400 });
    const envio = await registrarMensagemEnviada(getAdminDb(), params.id, texto, auth);
    return envio ? NextResponse.json({ envio }) : NextResponse.json({ erro: "Pasta não encontrada." }, { status: 404 });
  } catch (error) {
    return respostaDeErro("kanban/mensagem/PATCH", error);
  }
}
