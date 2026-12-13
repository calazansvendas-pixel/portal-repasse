"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import type { DadosRegra, Regra } from "@/lib/etapas/regras";

export type ResultadoSalvar = { regra: Regra } | { erro: string; conflito: boolean };

class FalhaApi extends Error {
  constructor(
    mensagem: string,
    readonly conflito: boolean
  ) {
    super(mensagem);
  }
}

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
  const jaCarregou = useRef(false);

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
      if (!res.ok || !json) throw new FalhaApi(json?.erro ?? `Falha na solicitação (HTTP ${res.status}).`, json?.conflito === true);
      return json;
    },
    [firebaseUser]
  );

  /** Devolve as regras lidas, ou null se a leitura falhou. */
  const recarregar = useCallback(async (): Promise<Regra[] | null> => {
    try {
      const json = await chamar("", "GET");
      setRegras(json.regras);
      setColaboradores(json.colaboradores);
      setPracas(json.pracas);
      setErro(null);
      jaCarregou.current = true;
      return json.regras;
    } catch (e) {
      // Depois do primeiro carregamento, uma falha não derruba os cards (e o que foi digitado neles).
      if (!jaCarregou.current) setErro(e instanceof Error ? e.message : "Não foi possível carregar as regras.");
      return null;
    } finally {
      setCarregando(false);
    }
  }, [chamar]);

  useEffect(() => {
    if (firebaseUser) recarregar();
  }, [firebaseUser, recarregar]);

  const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : "Falha ao salvar.");

  async function salvar(regra: DadosRegra, idOriginal: string, versaoEsperada: string | null): Promise<ResultadoSalvar> {
    try {
      const json = await chamar("", "PUT", { regra, idOriginal, ultimaAlteracaoEmEsperada: versaoEsperada });
      await recarregar();
      return { regra: json.regra };
    } catch (e) {
      return { erro: mensagemDe(e), conflito: e instanceof FalhaApi && e.conflito };
    }
  }

  async function sugerir(regra: DadosRegra): Promise<{ sugestaoIA: string; mensagens: DadosRegra["mensagens"] } | { erro: string }> {
    try {
      return await chamar("", "POST", regra);
    } catch (e) {
      return { erro: mensagemDe(e) };
    }
  }

  /** Devolve a mensagem de erro, se houver. */
  async function remover(id: string): Promise<string | null> {
    try {
      await chamar(`?id=${encodeURIComponent(id)}`, "DELETE");
      await recarregar();
      return null;
    } catch (e) {
      return mensagemDe(e);
    }
  }

  return {
    regras,
    colaboradores,
    pracas,
    carregando,
    erro,
    recarregar,
    salvar,
    sugerir,
    remover,
  };
}
