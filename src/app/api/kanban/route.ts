import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { FERIADOS_PADRAO } from "@/lib/kanban/feriados";
import { lerFeriados } from "@/lib/server/feriados";
import { carregarDocumentosBasicosOuPadrao } from "@/lib/server/documentosBasicos";
import { listarRegras } from "@/lib/server/etapas";
import { dispararPorDias } from "@/lib/server/gatilhoDias";
import { encerrarLotesDentroDoLimite, lerEstados } from "@/lib/server/lotesVolume";
import { iaConfigurada } from "@/lib/server/ia";
import { autorizarKanban, lerPlanilhaEnviada } from "@/lib/server/kanban";
import { retornarVencidas } from "@/lib/server/operacao";
import { importarPastas, listarPastas } from "@/lib/server/pastas";
import { respostaDeErro } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Planilha grande leva mais que o limite padrão da Vercel.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const auth = await autorizarKanban(req);
    if (auth instanceof NextResponse) return auth;
    const db = getAdminDb();
    const [pastas, regras, empreendimentos, feriados, documentosBasicos] = await Promise.all([
      listarPastas(db),
      listarRegras(db),
      listarEmpreendimentos(db),
      // Sem a lista, a fila abre com os feriados de base.
      lerFeriados(db).catch((e) => {
        console.error("[kanban/GET] feriados:", e);
        return FERIADOS_PADRAO;
      }),
      // Se a leitura falhar, a fila abre com a lista padrão.
      carregarDocumentosBasicosOuPadrao(db),
    ]);
    // O estado dos cards de lote não pode impedir a fila de abrir.
    const estadosLote = await lerEstados(db)
      .then((estados) => encerrarLotesDentroDoLimite(db, pastas, estados))
      .catch((e) => {
        console.error("[kanban/GET] alertas de lote:", e);
        return {};
      });
    // Uma falha ao devolver as vencidas não pode impedir a fila de abrir (a tela já as mostra como ativas).
    const retornadas = await retornarVencidas(db, pastas).catch((e) => {
      console.error("[kanban/GET] retorno das vencidas:", e);
      return pastas;
    });
    // Não há agendador: os dias parados são conferidos quando alguém abre a fila.
    const atuais = await dispararPorDias(db, retornadas).catch((e) => {
      console.error("[kanban/GET] alerta de dias:", e);
      return retornadas;
    });
    return NextResponse.json({
      estadosLote,
      pastas: atuais,
      regras,
      feriados,
      documentosBasicos,
      empreendimentos: empreendimentos.map((e) => ({ nome: e.nome, praca: e.praca })),
      iaDisponivel: iaConfigurada(),
    });
  } catch (error) {
    return respostaDeErro("kanban/GET", error);
  }
}

/** Grava uma planilha já conferida (lida no navegador). */
export async function POST(req: NextRequest) {
  try {
    const auth = await autorizarKanban(req, "importar_planilha");
    if (auth instanceof NextResponse) return auth;
    const pedido = await lerPlanilhaEnviada(req);
    if (pedido instanceof NextResponse) return pedido;
    const resumo = await importarPastas(getAdminDb(), pedido.linhas, pedido.nomeArquivo, auth, new Date().toISOString(), pedido.leitura);
    return NextResponse.json({ resumo });
  } catch (error) {
    return respostaDeErro("kanban/POST", error);
  }
}
