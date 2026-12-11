"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { DOC_PARAMETROS, lerParametros, PARAMETROS_PADRAO, type Parametros } from "@/lib/parametros";

export interface EstadoParametros {
  /** Só valem quando `carregando` é false e `erro` é null; antes disso são os padrões de fábrica. */
  parametros: Parametros;
  carregando: boolean;
  erro: string | null;
}

const INICIAL: EstadoParametros = { parametros: PARAMETROS_PADRAO, carregando: true, erro: null };
const ERRO_LEITURA = "Não foi possível ler os parâmetros comerciais. Confira a conexão e tente novamente.";
const PRAZO_MS = 10_000;

// Uma única assinatura compartilhada por quem estiver na tela.
let atual = INICIAL;
let cancelar: (() => void) | null = null;
const ouvintes = new Set<(e: EstadoParametros) => void>();

function publicar(novo: EstadoParametros) {
  atual = novo;
  ouvintes.forEach((f) => f(atual));
}

const falhar = () => publicar({ ...atual, carregando: false, erro: ERRO_LEITURA });

function assinar() {
  // Sem rede o Firestore não dá erro, só fica esperando: o prazo transforma a espera em aviso.
  const prazo = setTimeout(falhar, PRAZO_MS);
  const parar = onSnapshot(
    doc(db, "configuracoes", DOC_PARAMETROS),
    { includeMetadataChanges: true },
    (snap) => {
      // Cópia local não conta: só a resposta do servidor libera salvar e copiar.
      if (snap.metadata.fromCache) return;
      clearTimeout(prazo);
      const lidos = lerParametros(snap.data());
      // Não republica valores iguais, para não apagar o que a pessoa está digitando.
      if (!atual.carregando && !atual.erro && JSON.stringify(lidos) === JSON.stringify(atual.parametros)) return;
      publicar({ parametros: lidos, carregando: false, erro: null });
    },
    () => {
      clearTimeout(prazo);
      cancelar = null;
      falhar();
    }
  );
  cancelar = () => {
    clearTimeout(prazo);
    parar();
  };
}

function encerrar() {
  cancelar?.();
  cancelar = null;
  atual = INICIAL;
}

export function recarregarParametros() {
  encerrar();
  publicar(INICIAL);
  assinar();
}

export function useParametros(): EstadoParametros {
  const [estado, setEstado] = useState(atual);
  useEffect(() => {
    ouvintes.add(setEstado);
    setEstado(atual);
    if (!cancelar) assinar();
    return () => {
      ouvintes.delete(setEstado);
      if (!ouvintes.size) encerrar();
    };
  }, []);
  return estado;
}

export async function salvarParametros(novos: Parametros, autor: string) {
  await setDoc(doc(db, "configuracoes", DOC_PARAMETROS), { ...novos, atualizadoEm: new Date().toISOString(), atualizadoPorNome: autor }, { merge: true });
}
