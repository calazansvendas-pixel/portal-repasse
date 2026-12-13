// Mensagem ao corretor e resumo da pasta pelo Google Gemini. Só roda no servidor e só quando
// GEMINI_API_KEY está configurada; qualquer falha devolve o texto das regras.
import { etapaDoCatalogo, rotuloDaEtapa } from "@/lib/etapas/catalogo";
import type { Regra } from "@/lib/etapas/regras";
import { DOCUMENTOS_BASICOS } from "@/lib/kanban/documentos";
import { dataHoraCurta, type PastaOperacional } from "@/lib/kanban/pastas";

export const iaConfigurada = () => !!process.env.GEMINI_API_KEY;

export interface TextoDaPasta {
  mensagem: string;
  resumo: string[];
  origem: "ia" | "regras";
  /** Documentos pedidos só desta pasta, apontados pela IA. */
  documentos?: string[];
}

const MODELO = "gemini-3.5-flash-lite";

const INSTRUCAO = `Você escreve, em português do Brasil, a mensagem que uma colaboradora da Morar Construtora copia e envia ao corretor.
Regras obrigatórias:
1. Use somente os dados recebidos. Não suponha nem invente nada.
2. Nunca afirme que algo está aprovado, completo ou correto se os dados não dizem isso.
3. Só diga que houve conversa por telefone se "falouPorTelefone" for true.
4. Repita pendências e alertas da observação com as palavras originais.
5. A mensagem base já segue a política da etapa: preserve prazos, valores, ordem de assinatura e orientações dela.
6. Não cite empreendimento nem unidade: o cliente ainda não fechou a compra.
Responda em JSON: {"mensagem": string, "resumo": string[], "documentos": string[]} — "resumo" conta em ordem cronológica o que aconteceu com a pasta, uma frase por item; "documentos" lista só os documentos ou pendências que as observações pedem além da lista "documentosBasicos", com nome curto (vazio se não houver).`;

export async function gerarComIA(
  pasta: PastaOperacional,
  regra: Regra,
  falouPorTelefone: boolean,
  reserva: Omit<TextoDaPasta, "origem">
): Promise<TextoDaPasta> {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) return { ...reserva, origem: "regras" };
  // Vai só o necessário para a mensagem: nada de renda, CPF ou telefone.
  const dados = {
    cliente: pasta.cliente,
    documentosBasicos: DOCUMENTOS_BASICOS.map((d) => d.texto),
    etapaAtual: rotuloDaEtapa(pasta.etapa),
    politicaDaEtapa: regra.acao,
    passos: etapaDoCatalogo(pasta.etapa)?.passos,
    falouPorTelefone,
    historico: pasta.historicoImportacoes.slice(-20).map((h) => ({ quando: dataHoraCurta(h.dataHora), etapa: rotuloDaEtapa(h.etapa), observacao: h.observacao })),
    mensagemBase: reserva.mensagem,
  };
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: INSTRUCAO }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(dados) }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    });
    if (!res.ok) throw new Error(`Gemini respondeu ${res.status}`);
    const json = await res.json();
    const saida = JSON.parse(json.candidates?.[0]?.content?.parts?.[0]?.text ?? "") as { mensagem?: unknown; resumo?: unknown; documentos?: unknown };
    if (typeof saida.mensagem !== "string" || !saida.mensagem.trim()) throw new Error("Gemini sem mensagem");
    const resumo = Array.isArray(saida.resumo) ? saida.resumo.filter((x): x is string => typeof x === "string") : [];
    const documentos = (Array.isArray(saida.documentos) ? saida.documentos : [])
      .filter((x): x is string => typeof x === "string" && !!x.trim())
      .map((x) => x.trim().slice(0, 80))
      .slice(0, 10);
    return { mensagem: saida.mensagem.trim(), resumo: resumo.length ? resumo : reserva.resumo, origem: "ia", documentos };
  } catch (erro) {
    console.error("[ia] usando as regras:", erro instanceof Error ? erro.message : erro);
    return { ...reserva, origem: "regras" };
  }
}
