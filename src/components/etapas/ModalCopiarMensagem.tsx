"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Botao, Rotulo } from "@/components/admin/ui";
import { AvisoParametros } from "@/components/ui/AvisoParametros";
import { Modal } from "@/components/ui/Modal";
import { useParametros } from "@/lib/hooks/useParametros";
import { comRodape } from "@/lib/etapas/mensagens";
import { montarMensagem } from "@/lib/services/taskRouter";
import { avisar } from "@/lib/store/avisos";

const CAMPOS = [
  { id: "cliente", rotulo: "Cliente", obrigatorio: true },
  { id: "produto", rotulo: "Empreendimento", obrigatorio: true, marcador: "empreendimento" },
  { id: "unidade", rotulo: "Unidade", obrigatorio: true },
  { id: "financiamento", rotulo: "Financiamento", obrigatorio: true },
  { id: "observacao", rotulo: "Observação (opcional)", obrigatorio: false },
] as const;

type Valores = Record<(typeof CAMPOS)[number]["id"], string>;

interface Props {
  codigo: string;
  /** Texto do card, ainda com os {marcadores}. */
  modelo: string;
  produtoInicial: string;
  produtos: string[];
  onClose: () => void;
}

/** Preenche os dados do cliente antes de copiar. Nada é salvo nem enviado: é só copiar e colar. */
export function ModalCopiarMensagem({ codigo, modelo, produtoInicial, produtos, onClose }: Props) {
  const { parametros, carregando, erro } = useParametros();
  const pronto = !carregando && !erro;
  const [valores, setValores] = useState<Valores>({ cliente: "", produto: produtoInicial, unidade: "", financiamento: "", observacao: "" });
  const [falouPorTelefone, setFalou] = useState(false);
  // Só pede o que esta mensagem usa.
  const campos = CAMPOS.filter((c) => modelo.includes(`{${"marcador" in c ? c.marcador : c.id}}`));
  const faltando = campos.some((c) => c.obrigatorio && !valores[c.id].trim());
  const mensagem = comRodape(montarMensagem({ mensagens: { padrao: modelo } }, { etapa: codigo, ...valores }, { falouPorTelefone, parametros }), codigo);

  async function copiar() {
    if (!pronto) return;
    try {
      await navigator.clipboard.writeText(mensagem);
      avisar("Mensagem copiada.", 3000, "info");
      onClose();
    } catch {
      avisar("Não foi possível copiar. Selecione o texto da prévia e copie manualmente.");
    }
  }

  return (
    <Modal titulo={`Copiar mensagem · etapa ${codigo}`} onClose={onClose} largo>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!faltando) copiar();
        }}
      >
        {campos.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {campos.map((c) => (
              <label key={c.id} className={c.id === "observacao" ? "block sm:col-span-2" : "block"}>
                <Rotulo>{c.rotulo}</Rotulo>
                {c.id === "observacao" ? (
                  <textarea className="input-field min-h-[72px] resize-y" value={valores[c.id]} onChange={(e) => setValores((v) => ({ ...v, [c.id]: e.target.value }))} />
                ) : (
                  <input
                    className="input-field"
                    list={c.id === "produto" ? "produtos-da-mensagem" : undefined}
                    value={valores[c.id]}
                    onChange={(e) => setValores((v) => ({ ...v, [c.id]: e.target.value }))}
                  />
                )}
              </label>
            ))}
            <datalist id="produtos-da-mensagem">
              {produtos.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
        )}

        <label className="flex items-center gap-2 text-[13px] text-ink-primary dark:text-white">
          <input type="checkbox" className="h-4 w-4 accent-morar-primary" checked={falouPorTelefone} onChange={(e) => setFalou(e.target.checked)} />
          Falei com o corretor por telefone
        </label>

        <div>
          <Rotulo>Prévia</Rotulo>
          {pronto ? (
            <p className="whitespace-pre-wrap break-words rounded-md border border-morar-field bg-morar-panel p-3 text-[13px] text-ink-primary dark:bg-white/5 dark:text-white">
              {mensagem}
            </p>
          ) : (
            <AvisoParametros carregando={carregando} erro={erro} />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {faltando && <span className="mr-auto text-xs text-ink-muted">Preencha os campos para copiar.</span>}
          <Botao tom="editar" type="button" onClick={onClose}>
            Cancelar
          </Botao>
          <Botao tom="verde" type="submit" disabled={faltando || !pronto}>
            <Copy size={14} /> Copiar
          </Botao>
        </div>
      </form>
    </Modal>
  );
}
