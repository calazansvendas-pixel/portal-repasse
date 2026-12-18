"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { sincronizarEtapas, type Regra } from "@/lib/etapas/regras";
import type { ChecklistDoCard } from "@/lib/kanban/checklist";
import { definirDocumentosBasicos, type DocumentoBasico } from "@/lib/kanban/documentos";
import type { Feriado } from "@/lib/kanban/feriados";
import type { EstadoDoAlerta } from "@/lib/kanban/loteVolume";
import type { LoteImportacao, PastaComNotas, ResumoExclusao, Selecionada } from "@/lib/kanban/lotes";
import type { PastaOperacional } from "@/lib/kanban/pastas";
import type { LinhaImportada, ResumoDaAba } from "@/lib/kanban/planilha";
import { prepararCards } from "@/lib/hooks/prepararCards";
import type { Geracao, GeracaoDoLote } from "@/lib/server/iaCards";
import type { ItemPrevia, ResumoImportacao } from "@/lib/server/pastas";
import type { DadosDoRelatorio } from "@/lib/server/relatorios";
import type { MensagemEnviada } from "@/lib/types";

export interface DadosKanban {
  pastas: PastaOperacional[];
  regras: Regra[];
  feriados: Feriado[];
  empreendimentos: { nome: string; praca: string }[];
  iaDisponivel: boolean;
  /** A lista básica em vigor. */
  documentosBasicos: DocumentoBasico[];
  /** Espera e mensagem dos cards resumo de lote, pelo id do card de regra. */
  estadosLote: Record<string, EstadoDoAlerta>;
}

/** Voltar ao app antes disso não relê o quadro: poupa leituras do banco. */
const INTERVALO_DE_RELEITURA_MS = 30_000;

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
  const conferir = async (nomeArquivo: string, linhas: LinhaImportada[]): Promise<{ itens: ItemPrevia[]; etapasNovas: string[] }> =>
    chamar("/previa", "POST", { nomeArquivo, linhas });
  /** `contagem`: abas e linhas brutas lidas, para o lote registrar o que cada aba trouxe. */
  const importar = async (nomeArquivo: string, linhas: LinhaImportada[], contagem: { abas: ResumoDaAba[]; linhasBrutas: number }): Promise<ResumoImportacao> =>
    (await chamar("", "POST", { nomeArquivo, linhas, ...contagem })).resumo;
  const preparar = (ids: string[], andamento: (preparadas: number) => void) => prepararCards(chamar, ids, andamento);
  return { conferir, importar, preparar };
}

/** Relatório comparativo entre abas e lotes (rota /api/relatorios). */
export function useRelatorio() {
  const { firebaseUser } = useAuth();
  const [dados, setDados] = useState<DadosDoRelatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const recarregar = useCallback(async () => {
    if (!firebaseUser) return;
    setCarregando(true);
    try {
      const res = await fetch("/api/relatorios", { cache: "no-store", headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` } });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.erro ?? `Falha na solicitação (HTTP ${res.status}).`);
      setDados(json);
      setErro(null);
    } catch (e) {
      setErro(mensagemDe(e));
    } finally {
      setCarregando(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  return { dados, erro, carregando, recarregar };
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

  const conferirExclusao = async (importId: string): Promise<PastaComNotas[]> => (await chamar(`/lotes/${importId}`, "GET")).comNotas;

  async function excluir(importId: string, selecionadas: Selecionada[]): Promise<ResumoExclusao> {
    try {
      return (await chamar(`/lotes/${importId}`, "DELETE", { excluir: selecionadas })).resumo;
    } finally {
      await recarregar();
    }
  }

  return { lotes, erro, conferirExclusao, excluir };
}

/** Quadro da Fila Kanban. */
export function useKanban() {
  const { firebaseUser } = useAuth();
  const chamar = useChamarKanban();
  const [dados, setDados] = useState<DadosKanban | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const jaCarregou = useRef(false);
  const lidoEm = useRef(0);
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    try {
      const json: DadosKanban = await chamar("", "GET");
      // Uma resposta antiga que chega depois não sobrescreve a mais nova.
      if (meu !== pedido.current) return;
      lidoEm.current = Date.now();
      sincronizarEtapas(json.regras, json.pastas.map((p) => p.etapa));
      definirDocumentosBasicos(json.documentosBasicos);
      setDados(json);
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

  // O celular deixa o app aberto de um dia para o outro: ao voltar, relê o quadro.
  useEffect(() => {
    if (!firebaseUser) return;
    let relendo = false;
    const voltar = async () => {
      if (relendo || document.visibilityState !== "visible" || Date.now() - lidoEm.current < INTERVALO_DE_RELEITURA_MS) return;
      relendo = true;
      await recarregar();
      relendo = false;
    };
    document.addEventListener("visibilitychange", voltar);
    window.addEventListener("focus", voltar);
    window.addEventListener("online", voltar);
    return () => {
      document.removeEventListener("visibilitychange", voltar);
      window.removeEventListener("focus", voltar);
      window.removeEventListener("online", voltar);
    };
  }, [firebaseUser, recarregar]);

  // Retoma, uma vez por abertura, o que a importação marcou e ainda não foi preparado.
  const [preparando, setPreparando] = useState(0);
  const retomou = useRef(false);
  useEffect(() => {
    if (!dados?.iaDisponivel || retomou.current) return;
    retomou.current = true;
    const ids = dados.pastas.filter((p) => p.iaPendente).map((p) => p.id);
    if (!ids.length) return;
    setPreparando(ids.length);
    prepararCards(chamar, ids, (feitas) => {
      setPreparando(Math.max(ids.length - feitas, 0));
      recarregar();
    }).finally(() => setPreparando(0));
  }, [dados, chamar, recarregar]);

  // Referência estável: o histórico não é pedido de novo a cada desenho do quadro.
  const carregarEnvios = useCallback(async (id: string): Promise<MensagemEnviada[]> => (await chamar(`/${id}/mensagem`, "GET")).envios, [chamar]);

  /** Devolve a mensagem de erro, se houver. */
  async function baixar(id: string, documento: string, marcado: boolean): Promise<string | null> {
    try {
      await chamar(`/${id}`, "PATCH", { documento, marcado });
      return null;
    } catch (e) {
      return mensagemDe(e);
    }
  }

  const gerarComIA = (id: string, modo: string, falouPorTelefone: boolean, checklist: ChecklistDoCard, forcar: boolean): Promise<Geracao> =>
    chamar(`/${id}/mensagem`, "POST", { modo, falouPorTelefone, checklist, forcar });

  /** Só para o log de auditoria: uma falha aqui não interrompe quem copiou. */
  const registrarCopia = (id: string, copia: { modo: string; falouPorTelefone: boolean; origem: "ia" | "regras"; texto: string }) => {
    chamar(`/${id}/mensagem`, "PUT", copia).catch(() => {});
  };

  const registrarEnvio = (id: string, texto: string) => gravar(`/${id}/mensagem`, "PATCH", { texto });

  /** Grava e relê o quadro. Devolve a mensagem de erro, se houver. */
  async function gravar(caminho: string, method: string, corpo?: object): Promise<string | null> {
    try {
      await chamar(caminho, method, corpo);
      return null;
    } catch (e) {
      return mensagemDe(e);
    } finally {
      await recarregar();
    }
  }
  const adicionarNota = (id: string, texto: string) => gravar(`/${id}/notas`, "POST", { texto });
  const aguardar = (id: string, motivo: string) => gravar(`/${id}/aguardando`, "POST", { motivo });
  const retomar = (id: string) => gravar(`/${id}/aguardando`, "DELETE");
  const concluir = (id: string, resumo: string) => gravar(`/${id}/concluir`, "POST", { resumo });
  const reabrir = (id: string) => gravar(`/${id}/concluir`, "DELETE");
  const adicionarItem = (id: string, texto: string) => gravar(`/${id}/itens`, "POST", { texto });
  const removerItem = (id: string, item: string) => gravar(`/${id}/itens`, "DELETE", { item });

  const lote = {
    onGerar: async (id: string): Promise<GeracaoDoLote> => {
      const texto: GeracaoDoLote = await chamar(`/alertas/${id}/mensagem`, "POST");
      // Mantém a mensagem se o card for remontado pelo filtro.
      if (texto.origem === "ia") {
        setDados((d) => d && { ...d, estadosLote: { ...d.estadosLote, [id]: { ...d.estadosLote[id], mensagem: texto.mensagem, mensagemHash: texto.hash } } });
      }
      return texto;
    },
    onCopiar: (id: string, origem: "ia" | "regras") => void chamar(`/alertas/${id}/mensagem`, "PUT", { origem }).catch(() => {}),
    onAguardar: (id: string, motivo: string) => gravar(`/alertas/${id}/aguardando`, "POST", { motivo }),
    onRetomar: (id: string) => gravar(`/alertas/${id}/aguardando`, "DELETE"),
  };

  return { lote, dados, erro, preparando, recarregar, baixar, gerarComIA, registrarCopia, registrarEnvio, carregarEnvios, adicionarNota, aguardar, retomar, concluir, reabrir, adicionarItem, removerItem };
}
