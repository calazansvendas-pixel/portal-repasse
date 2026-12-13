"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import type { Regra } from "@/lib/etapas/regras";
import type { LoteImportacao, ResumoExclusao } from "@/lib/kanban/lotes";
import type { PastaOperacional } from "@/lib/kanban/pastas";
import type { LinhaImportada } from "@/lib/kanban/planilha";
import type { TextoDaPasta } from "@/lib/server/ia";
import type { ItemPrevia, ResumoImportacao } from "@/lib/server/pastas";

export interface DadosKanban {
  pastas: PastaOperacional[];
  regras: Regra[];
  empreendimentos: { nome: string; praca: string }[];
  iaDisponivel: boolean;
}

const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir.");

/** Chamada autenticada às rotas /api/kanban. */
function useChamarKanban() {
  const { firebaseUser } = useAuth();
  return useCallback(
    async (caminho: string, method: string, corpo?: object) => {
      if (!firebaseUser) throw new Error("Sessão encerrada.");
      const res = await fetch(`/api/kanban${caminho}`, {
        method,
        cache: "no-store",
        headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.erro ?? `Falha na solicitação (HTTP ${res.status}).`);
      return json;
    },
    [firebaseUser]
  );
}

/** Tela "Importar Planilha": confere (sem gravar) e depois grava. */
export function useImportacao() {
  const chamar = useChamarKanban();
  const conferir = async (nomeArquivo: string, linhas: LinhaImportada[]): Promise<ItemPrevia[]> =>
    (await chamar("/previa", "POST", { nomeArquivo, linhas })).itens;
  const importar = async (nomeArquivo: string, linhas: LinhaImportada[]): Promise<ResumoImportacao> =>
    (await chamar("", "POST", { nomeArquivo, linhas })).resumo;
  return { conferir, importar };
}

/** Histórico de planilhas importadas. `versao` muda quando uma nova é gravada. */
export function useLotes(versao: number) {
  const { firebaseUser } = useAuth();
  const chamar = useChamarKanban();
  const [lotes, setLotes] = useState<LoteImportacao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    try {
      setLotes((await chamar("/lotes", "GET")).lotes);
      setErro(null);
    } catch (e) {
      setErro(mensagemDe(e));
    }
  }, [chamar]);

  useEffect(() => {
    if (firebaseUser) recarregar();
  }, [firebaseUser, recarregar, versao]);

  async function excluir(importId: string): Promise<ResumoExclusao> {
    try {
      return (await chamar(`/lotes/${importId}`, "DELETE")).resumo;
    } finally {
      await recarregar();
    }
  }

  return { lotes, erro, excluir };
}

/** Quadro da Fila Kanban. */
export function useKanban() {
  const { firebaseUser } = useAuth();
  const chamar = useChamarKanban();
  const [dados, setDados] = useState<DadosKanban | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const jaCarregou = useRef(false);

  const recarregar = useCallback(async () => {
    try {
      setDados(await chamar("", "GET"));
      setErro(null);
      jaCarregou.current = true;
    } catch (e) {
      // Depois do primeiro carregamento, uma falha não tira o quadro da tela.
      if (!jaCarregou.current) setErro(mensagemDe(e));
    }
  }, [chamar]);

  useEffect(() => {
    if (firebaseUser) recarregar();
  }, [firebaseUser, recarregar]);

  /** Devolve a mensagem de erro, se houver. */
  async function marcar(id: string, etapa: string, marcados: string[]): Promise<string | null> {
    try {
      await chamar(`/${id}`, "PATCH", { etapa, marcados });
      return null;
    } catch (e) {
      return mensagemDe(e);
    }
  }

  /** Devolve a mensagem de erro, se houver. */
  async function baixar(id: string, documento: string, marcado: boolean): Promise<string | null> {
    try {
      await chamar(`/${id}`, "PATCH", { documento, marcado });
      return null;
    } catch (e) {
      return mensagemDe(e);
    }
  }

  const gerarComIA = (id: string, modo: string, falouPorTelefone: boolean): Promise<TextoDaPasta> =>
    chamar(`/${id}/mensagem`, "POST", { modo, falouPorTelefone });

  return { dados, erro, recarregar, marcar, baixar, gerarComIA };
}
