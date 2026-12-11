"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import type { EmpreendimentoComVinculos } from "@/lib/empreendimentos";

/** Catálogo de empreendimentos: fonte única dos seletores. `comVinculos` traz o uso de cada um. */
export function useEmpreendimentos(comVinculos = false) {
  const { firebaseUser } = useAuth();
  const [empreendimentos, setEmpreendimentos] = useState<EmpreendimentoComVinculos[]>([]);
  const [podeEditar, setPodeEditar] = useState(false);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const chamar = useCallback(
    async (caminho: string, init: RequestInit = {}) => {
      const token = await firebaseUser!.getIdToken();
      const res = await fetch(`/api/empreendimentos${caminho}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.erro ?? `Falha no catálogo de empreendimentos (HTTP ${res.status}).`);
      return json;
    },
    [firebaseUser]
  );

  const recarregar = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const json = await chamar(comVinculos ? "?vinculos=1" : "");
      setEmpreendimentos(json.empreendimentos);
      setPodeEditar(json.podeEditar);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar os empreendimentos.");
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, chamar, comVinculos]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  /** Executa a mudança e relê a lista; devolve a mensagem de erro, se houver. */
  async function mudar(caminho: string, method: string, corpo?: object): Promise<string | null> {
    try {
      await chamar(caminho, { method, body: corpo ? JSON.stringify(corpo) : undefined });
      await recarregar();
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "Falha ao salvar.";
    }
  }

  return {
    empreendimentos,
    /** Nomes dos marcados como ativos, em ordem alfabética. */
    ativos: empreendimentos.filter((e) => e.ativo).map((e) => e.nome),
    podeEditar,
    loading,
    erro,
    recarregar,
    adicionar: (nome: string, praca: string) => mudar("", "POST", { nome, praca }),
    alterar: (id: string, campos: { ativo?: boolean; praca?: string }) => mudar(`/${id}`, "PATCH", campos),
    excluir: (id: string) => mudar(`/${id}`, "DELETE"),
  };
}
