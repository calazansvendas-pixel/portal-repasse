"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { Botao, Interruptor } from "@/components/admin/ui";
import { useAuth } from "@/lib/auth/AuthContext";
import { LIMITE_DO_TITULO, MAXIMO_DE_BASICOS, listaPadrao, type DocumentoBasico } from "@/lib/kanban/documentos";

type Aviso = { tom: "ok" | "erro" | "info"; texto: string };

/** A lista básica cobrada antes da etapa 2.00. Só vale depois de "Salvar Lista". */
export function DocumentosBasicos() {
  const { firebaseUser } = useAuth();
  const [itens, setItens] = useState<DocumentoBasico[] | null>(null);
  const [salvos, setSalvos] = useState("");
  // Versão da lista que está na tela: o servidor recusa salvar por cima de outra.
  const [versao, setVersao] = useState("");
  const [conflito, setConflito] = useState(false);
  const [novo, setNovo] = useState("");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState(false);

  /** A lista gravada; lança o motivo quando falha. */
  const chamar = useCallback(
    async (method: "GET" | "PUT", corpo?: object): Promise<{ itens: DocumentoBasico[]; versao: string }> => {
      if (!firebaseUser) throw new Error("Sessão encerrada.");
      const res = await fetch("/api/admin/documentos-basicos", {
        method,
        cache: "no-store",
        headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
      const json = await res.json().catch(() => null);
      if (res.status === 409) setConflito(true);
      if (!res.ok || !json) throw new Error(json?.erro ?? `Falha na solicitação (HTTP ${res.status}).`);
      return json;
    },
    [firebaseUser]
  );

  const receber = (lida: { itens: DocumentoBasico[]; versao: string }) => {
    setItens(lida.itens);
    setSalvos(JSON.stringify(lida.itens));
    setVersao(lida.versao);
    setConflito(false);
  };
  const falhou = (e: unknown) => setAviso({ tom: "erro", texto: e instanceof Error ? e.message : "Não foi possível concluir." });

  useEffect(() => {
    if (firebaseUser) chamar("GET").then(receber, falhou);
  }, [firebaseUser, chamar]);

  const mudar = (lista: DocumentoBasico[]) => {
    setItens(lista.map((d, i) => ({ ...d, ordem: i + 1 })));
    setAviso(null);
  };
  const editar = (id: string, campos: Partial<DocumentoBasico>) => mudar(itens!.map((d) => (d.id === id ? { ...d, ...campos } : d)));
  const mover = (posicao: number, passo: -1 | 1) => {
    const lista = [...itens!];
    [lista[posicao], lista[posicao + passo]] = [lista[posicao + passo], lista[posicao]];
    mudar(lista);
  };

  function adicionar(e: FormEvent) {
    e.preventDefault();
    if (!itens || !novo.trim()) return;
    const id = `basico_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    mudar([...itens, { id, titulo: novo.trim(), ativo: true, ordem: 0 }]);
    setNovo("");
  }

  async function salvar() {
    setOcupado(true);
    setAviso(null);
    try {
      receber(await chamar("PUT", { itens, versao }));
      setAviso({ tom: "ok", texto: "Lista salva. Vale para os checklists e mensagens a partir de agora." });
    } catch (e) {
      falhou(e);
    } finally {
      setOcupado(false);
    }
  }

  const alterada = !!itens && JSON.stringify(itens) !== salvos;

  return (
    <section className="surface-card overflow-hidden">
      <header className="card-header">
        <h2 className="section-label">Documentos Básicos para Aprovação</h2>
        <p className="mt-1 text-xs text-ink-muted">Cobrados no checklist e nas mensagens das etapas iniciais (antes da 2.00).</p>
      </header>

      {!itens ? (
        aviso?.tom !== "erro" && <p className="p-4 text-sm text-ink-muted sm:px-5">Carregando…</p>
      ) : (
        <>
          {itens.length ? (
            <ol className="divide-y divide-morar-divider dark:divide-white/10">
              {itens.map((d, i) => (
                <li key={d.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                  <input
                    className={`input-field min-w-0 sm:flex-1 ${d.ativo ? "" : "text-ink-muted line-through"}`}
                    aria-label={`Documento ${i + 1}`}
                    maxLength={LIMITE_DO_TITULO}
                    value={d.titulo}
                    onChange={(e) => editar(d.id, { titulo: e.target.value })}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <span className="mr-auto flex items-center gap-2 text-xs text-ink-secondary sm:mr-0 sm:w-24 dark:text-white/70">
                      <Interruptor ligado={d.ativo} onChange={(ativo) => editar(d.id, { ativo })} rotulo={`${d.ativo ? "Desativar" : "Ativar"} ${d.titulo}`} />
                      {d.ativo ? "Ativo" : "Inativo"}
                    </span>
                    <Botao tom="editar" className="min-h-[44px] min-w-[44px]" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${d.titulo}`}>
                      <ChevronUp size={16} strokeWidth={2} />
                    </Botao>
                    <Botao tom="editar" className="min-h-[44px] min-w-[44px]" disabled={i === itens.length - 1} onClick={() => mover(i, 1)} aria-label={`Descer ${d.titulo}`}>
                      <ChevronDown size={16} strokeWidth={2} />
                    </Botao>
                    <Botao className="min-h-[44px] min-w-[44px]" onClick={() => mudar(itens.filter((x) => x.id !== d.id))} aria-label={`Remover ${d.titulo}`}>
                      <Trash2 size={16} strokeWidth={1.75} />
                    </Botao>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-4 py-3 text-sm text-ink-muted sm:px-5">Lista vazia: nenhum documento básico será cobrado.</p>
          )}
          <form onSubmit={adicionar} className="flex flex-col gap-2 border-t border-morar-divider px-4 py-3 sm:flex-row sm:px-5 dark:border-white/10">
            <input className="input-field min-w-0 sm:flex-1" aria-label="Novo documento" placeholder="Novo documento" maxLength={LIMITE_DO_TITULO} value={novo} onChange={(e) => setNovo(e.target.value)} />
            <Botao type="submit" tom="editar" disabled={!novo.trim() || itens.length >= MAXIMO_DE_BASICOS}>
              Adicionar documento
            </Botao>
          </form>
        </>
      )}

      {aviso && (
        <p role={aviso.tom === "erro" ? "alert" : "status"} className={`px-4 pb-3 text-sm sm:px-5 ${aviso.tom === "erro" ? "text-status-danger" : aviso.tom === "ok" ? "text-status-success" : "text-ink-secondary"}`}>
          {aviso.texto}
        </p>
      )}

      {conflito && (
        <div className="px-4 pb-3 sm:px-5">
          <Botao
            tom="editar"
            className="min-h-[44px]"
            disabled={ocupado}
            onClick={() => {
              setAviso(null);
              chamar("GET").then(receber, falhou);
            }}
          >
            Carregar a lista atual (descarta as minhas alterações)
          </Botao>
        </div>
      )}

      {itens && (
        <footer className="card-footer flex flex-wrap items-center justify-end gap-2">
          {alterada && <span className="mr-auto font-semibold">Há alterações não salvas.</span>}
          <Botao
            tom="editar"
            disabled={ocupado}
            onClick={() => {
              mudar(listaPadrao());
              setAviso({ tom: "info", texto: "Lista padrão carregada: clique em Salvar Lista para valer." });
            }}
          >
            Restaurar lista padrão
          </Botao>
          <Botao tom="verde" disabled={ocupado || !alterada} onClick={salvar}>
            {ocupado ? "Salvando…" : "Salvar Lista"}
          </Botao>
        </footer>
      )}
    </section>
  );
}
