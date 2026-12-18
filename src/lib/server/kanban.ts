import { NextRequest, NextResponse } from "next/server";
import { temMenu, type MenuId } from "@/lib/auth/menus";
import { limparLinha, type LinhaImportada, type ResumoDaAba } from "@/lib/kanban/planilha";
import type { ContagemDaLeitura } from "@/lib/server/pastas";
import { autenticar, type Autenticado } from "@/lib/server/autenticar";

const MAXIMO_DE_LINHAS = 3000;

/** Quem tem o menu pedido: "Fila Kanban" (padrão), "Importar Planilha" ou "Relatórios". */
export async function autorizarKanban(req: NextRequest, menu: MenuId = "fila_kanban"): Promise<Autenticado | NextResponse> {
  const auth = await autenticar(req);
  if (auth instanceof NextResponse) return auth;
  if (!temMenu(auth.perfil, menu)) {
    const erro =
      menu === "importar_planilha"
        ? "Só Gerência, Coordenação e Análise importam planilhas."
        : menu === "relatorios"
          ? "Só Gerência, Coordenação e Análise acessam os relatórios."
          : "Seu perfil não acessa a Fila Kanban.";
    return NextResponse.json({ erro }, { status: 403 });
  }
  return auth;
}

/** Corpo enviado pela tela de importação (na conferência e na gravação). */
export async function lerPlanilhaEnviada(req: NextRequest): Promise<{ nomeArquivo: string; linhas: LinhaImportada[]; leitura: ContagemDaLeitura } | NextResponse> {
  const erro = (mensagem: string) => NextResponse.json({ erro: mensagem }, { status: 400 });
  const corpo = (await req.json().catch(() => null)) as { nomeArquivo?: unknown; linhas?: unknown; abas?: unknown; linhasBrutas?: unknown } | null;
  const nomeArquivo = typeof corpo?.nomeArquivo === "string" ? corpo.nomeArquivo.trim().slice(0, 160) : "";
  const brutas = Array.isArray(corpo?.linhas) ? corpo.linhas : [];
  if (!nomeArquivo || !brutas.length) return erro("A planilha não tem linhas para importar.");
  if (brutas.length > MAXIMO_DE_LINHAS) return erro(`A planilha tem mais de ${MAXIMO_DE_LINHAS} linhas. Divida em partes.`);
  const linhas = brutas.map(limparLinha).filter((l): l is LinhaImportada => !!l);
  if (!linhas.length) return erro("Nenhuma linha com cliente e etapa válida.");
  return { nomeArquivo, linhas, leitura: lerContagem(corpo?.abas, corpo?.linhasBrutas) };
}

/** As contagens por aba que vieram do navegador, conferidas: nomes curtos, números inteiros e sem exagero. */
function lerContagem(abasBrutas: unknown, brutas: unknown): ContagemDaLeitura {
  const inteiro = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : 0);
  const abas = (Array.isArray(abasBrutas) ? abasBrutas : []).slice(0, 60).flatMap((a): ResumoDaAba[] => {
    const nome = typeof a?.nome === "string" ? a.nome.trim().slice(0, 40) : "";
    return nome ? [{ nome, linhas: inteiro(a.linhas) }] : [];
  });
  return { abas, linhasBrutas: inteiro(brutas) };
}
