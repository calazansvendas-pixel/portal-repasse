"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import type { DadosRegra, Regra } from "@/lib/etapas/regras";

export interface Colaborador {
  uid: string;
  nome: string;
  cargo: string;
}

/** Regras das 26 etapas e as listas dos seletores (tudo pela rota /api/etapas). */
export function useRegrasEtapas() {
  const { firebaseUser } = useAuth();
  const [regras, setRegras] = useState<Regra[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [pracas, setPracas] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const chamar = useCallback(
    async (caminho: string, method: string, corpo?: object) => {
      if (!firebaseUser) throw new Error("Sessão encerrada.");
      const res = await fetch(`/api/etapas${caminho}`, {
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

  const recarregar = useCallback(async () => {
    try {
      const json = await chamar("", "GET");
      setRegras(json.regras);
      setColaboradores(json.colaboradores);
      setPracas(json.pracas);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as regras.");
    } finally {
      setCarregando(false);
    }
  }, [chamar]);

  useEffect(() => {
    if (firebaseUser) recarregar();
  }, [firebaseUser, recarregar]);

  /** Executa e relê; devolve a mensagem de erro, se houver. */
  async function mudar(caminho: string, method: string, corpo?: object): Promise<string | null> {
    try {
      await chamar(caminho, method, corpo);
      await recarregar();
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "Falha ao salvar.";
    }
  }

  return {
    regras,
    colaboradores,
    pracas,
    carregando,
    erro,
    salvar: (regra: DadosRegra, idOriginal: string) => mudar("", "PUT", { regra, idOriginal }),
    remover: (id: string) => mudar(`?id=${encodeURIComponent(id)}`, "DELETE"),
  };
}
