"use client";

import { useState } from "react";
import { Topbar } from "@/components/layout/Topbar";
import { HistoricoImportacoes } from "@/components/importacao/HistoricoImportacoes";
import { Conferencia, type PlanilhaConferida } from "@/components/importacao/Conferencia";
import { Resultado } from "@/components/importacao/Resultado";
import { ZonaDeArquivo } from "@/components/importacao/ZonaDeArquivo";
import { useImportacao } from "@/lib/hooks/useKanban";
import { lerArquivo } from "@/lib/kanban/lerArquivo";
import type { ResumoImportacao } from "@/lib/server/pastas";

const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível ler a planilha.");

export default function ImportarPlanilhaPage() {
  const { conferir, importar, preparar } = useImportacao();
  const [preparo, setPreparo] = useState<{ total: number; feitas: number; fim: boolean } | null>(null);
  const [planilha, setPlanilha] = useState<PlanilhaConferida | null>(null);
  const [resultado, setResultado] = useState<ResumoImportacao | null>(null);
  const [ocupado, setOcupado] = useState<"lendo" | "gravando" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versaoLotes, setVersaoLotes] = useState(0);

  function recomecar() {
    setPlanilha(null);
    setResultado(null);
    setPreparo(null);
    setErro(null);
  }

  /** Lê o arquivo e compara com o banco. Nada é gravado aqui. */
  async function escolher(arquivo: File) {
    recomecar();
    setOcupado("lendo");
    try {
      const leitura = await lerArquivo(arquivo);
      if (!leitura.linhas.length) {
        const exemplo = leitura.ignoradas[0];
        throw new Error(`Nenhuma linha pôde ser importada${exemplo ? ` (ex.: linha ${exemplo.linha}, ${exemplo.motivo})` : ": a planilha está vazia"}.`);
      }
      setPlanilha({ nomeArquivo: arquivo.name, leitura, ...(await conferir(arquivo.name, leitura.linhas)) });
    } catch (e) {
      setErro(mensagemDe(e));
    } finally {
      setOcupado(null);
    }
  }

  async function confirmar() {
    if (!planilha) return;
    setErro(null);
    setOcupado("gravando");
    try {
      const resumo = await importar(planilha.nomeArquivo, planilha.leitura.linhas, { abas: planilha.leitura.abas, linhasBrutas: planilha.leitura.linhasBrutas });
      setResultado(resumo);
      setPlanilha(null);
      // Sem esperar: a importação já terminou.
      const total = resumo.pendentesIA.length;
      setPreparo({ total, feitas: 0, fim: !total });
      if (total) preparar(resumo.pendentesIA, (feitas) => setPreparo({ total, feitas, fim: false })).then((feitas) => setPreparo({ total, feitas, fim: true }));
    } catch (e) {
      setErro(mensagemDe(e));
    } finally {
      setOcupado(null);
      // Mesmo com erro no meio, o lote pode ter sido registrado.
      setVersaoLotes((v) => v + 1);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Topbar titulo="Importar Planilha" />

      {erro && (
        <p role="alert" className="rounded-md border border-status-danger/30 bg-status-danger/10 p-3 text-sm text-status-danger">
          {erro}
        </p>
      )}

      {resultado ? (
        <>
          <Resultado resumo={resultado} onOutra={recomecar} />
          {preparo && (
            <p role="status" className="surface-card px-4 py-2 text-sm text-ink-secondary dark:text-white/70">
              {!preparo.total
                ? "Nenhum card com novidade: a IA não foi chamada."
                : !preparo.fim
                  ? `Preparando cards com IA: ${preparo.feitas} de ${preparo.total}. Pode ir para a fila, que ela continua o que faltar.`
                  : preparo.feitas === preparo.total
                    ? `A IA preparou ${preparo.feitas} ${preparo.feitas === 1 ? "card" : "cards"}.`
                    : `A IA preparou ${preparo.feitas} de ${preparo.total} cards. Os demais mostram a mensagem das regras.`}
            </p>
          )}
        </>
      ) : planilha ? (
        <Conferencia planilha={planilha} gravando={ocupado === "gravando"} onConfirmar={confirmar} onCancelar={recomecar} />
      ) : (
        <ZonaDeArquivo lendo={ocupado === "lendo"} onArquivo={escolher} />
      )}

      {/* Excluir um lote deixa a conferência ou o resultado abertos desatualizados: volta ao início. */}
      <HistoricoImportacoes versao={versaoLotes} bloqueado={ocupado !== null} onExcluido={recomecar} />
    </div>
  );
}
