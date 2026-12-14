"use client";

import { Copy, MessageCircle, Printer } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { DocumentoPlaybook } from "@/components/etapas/DocumentoPlaybook";
import { Modal } from "@/components/ui/Modal";
import { textoCompleto, textoWhatsApp, type Playbook } from "@/lib/etapas/playbook";
import { avisar } from "@/lib/store/avisos";

async function copiar(texto: string, aviso: string) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar(aviso, 3000, "info");
  } catch {
    avisar("Não foi possível copiar. Use “Imprimir / Salvar PDF” ou selecione o texto na tela.");
  }
}

export function ModalPlaybookEtapas({ playbook, onClose }: { playbook: Playbook; onClose: () => void }) {
  return (
    <Modal titulo="Playbook da Equipe" onClose={onClose} largo>
      <div className="playbook flex flex-col gap-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap print:hidden">
          <Botao tom="verde" onClick={() => window.print()}>
            <Printer size={14} /> Imprimir / Salvar PDF
          </Botao>
          <Botao tom="editar" onClick={() => copiar(textoWhatsApp(playbook), "Resumo copiado. É só colar no grupo.")}>
            <MessageCircle size={14} /> Copiar Resumo para WhatsApp
          </Botao>
          <Botao tom="editar" onClick={() => copiar(textoCompleto(playbook), "Playbook completo copiado.")}>
            <Copy size={14} /> Copiar Playbook Completo
          </Botao>
          <Botao tom="editar" onClick={onClose}>
            Fechar
          </Botao>
        </div>
        <DocumentoPlaybook playbook={playbook} />
      </div>
    </Modal>
  );
}
