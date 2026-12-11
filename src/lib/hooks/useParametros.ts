"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { DOC_PARAMETROS, lerParametros, PARAMETROS_PADRAO, type Parametros } from "@/lib/parametros";

// Uma única assinatura compartilhada por todos os cards da tela.
let atual: Parametros = PARAMETROS_PADRAO;
let cancelar: (() => void) | null = null;
const ouvintes = new Set<(p: Parametros) => void>();

export function useParametros(): Parametros {
  const [parametros, setParametros] = useState(atual);
  useEffect(() => {
    ouvintes.add(setParametros);
    setParametros(atual);
    cancelar ??= onSnapshot(
      doc(db, "configuracoes", DOC_PARAMETROS),
      (snap) => {
        atual = lerParametros(snap.data());
        ouvintes.forEach((f) => f(atual));
      },
      () => {
        // Sem permissão ou sem rede: valem os padrões.
        cancelar = null;
      }
    );
    return () => {
      ouvintes.delete(setParametros);
      if (!ouvintes.size) {
        cancelar?.();
        cancelar = null;
      }
    };
  }, []);
  return parametros;
}

export async function salvarParametros(novos: Parametros, autor: string) {
  await setDoc(doc(db, "configuracoes", DOC_PARAMETROS), { ...novos, atualizadoEm: new Date().toISOString(), atualizadoPorNome: autor }, { merge: true });
}
