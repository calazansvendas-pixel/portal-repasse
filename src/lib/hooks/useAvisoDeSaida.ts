"use client";

// Pede confirmação antes de perder o que foi digitado: ao fechar ou recarregar a aba e ao clicar num
// link do próprio app. O gesto "voltar" do navegador não passa por aqui.
import { useEffect } from "react";

export const PERGUNTA_DE_SAIDA = "Há alterações não salvas. Sair desta tela e descartar o que foi digitado?";

interface Clique {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}

/** O clique neste link troca de tela nesta mesma aba? Link para outro site fica com o aviso do navegador. */
export function trocaDeTela(c: Clique, link: { href: string; target: string; download: boolean }, atual: string): boolean {
  if (c.defaultPrevented || c.button !== 0 || c.metaKey || c.ctrlKey || c.shiftKey || c.altKey) return false;
  if (link.download || (link.target && link.target !== "_self")) return false;
  const destino = new URL(link.href, atual);
  const aqui = new URL(atual);
  return destino.origin === aqui.origin && destino.pathname !== aqui.pathname;
}

// Vários cards com rascunho fazem uma pergunta só.
let pendentes = 0;

function aoFechar(e: BeforeUnloadEvent) {
  e.preventDefault();
  e.returnValue = "";
}

function aoClicar(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || !trocaDeTela(e, { href: a.href, target: a.target, download: a.hasAttribute("download") }, window.location.href)) return;
  if (window.confirm(PERGUNTA_DE_SAIDA)) return;
  e.preventDefault();
  e.stopPropagation();
}

export function useAvisoDeSaida(alterado: boolean) {
  useEffect(() => {
    if (!alterado) return;
    if (pendentes++ === 0) {
      window.addEventListener("beforeunload", aoFechar);
      // Na captura, antes do roteador do Next tratar o clique.
      window.addEventListener("click", aoClicar, true);
    }
    return () => {
      if (--pendentes === 0) {
        window.removeEventListener("beforeunload", aoFechar);
        window.removeEventListener("click", aoClicar, true);
      }
    };
  }, [alterado]);
}
