"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useEmpreendimentos } from "@/lib/hooks/useEmpreendimentos";
import { PRACAS_SUGERIDAS } from "@/lib/empreendimentos";
import { LIMITE_NOME, type EmpreendimentoComVinculos } from "@/lib/empreendimentos";
import { cn } from "@/lib/utils/cn";
import { Botao, Interruptor, Rotulo } from "./ui";

function opcoesDePraca(salva: string) {
  return !salva || PRACAS_SUGERIDAS.includes(salva) ? PRACAS_SUGERIDAS : [salva, ...PRACAS_SUGERIDAS];
}

export function CatalogoEmpreendimentos() {
  const catalogo = useEmpreendimentos(true);
  const [nome, setNome] = useState("");
  const [praca, setPraca] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<EmpreendimentoComVinculos | null>(null);

  async function executar(acao: () => Promise<string | null>) {
    setSalvando(true);
    setErro(null);
    const falha = await acao();
    setSalvando(false);
    setErro(falha);
    return !falha;
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    if (await executar(() => catalogo.adicionar(nome, praca))) {
      setNome("");
      setPraca("");
    }
  }

  const vinculados = excluindo?.vinculos?.colaboradores ?? 0;

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      <form onSubmit={adicionar} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
        <label className="block">
          <Rotulo>Nome do empreendimento</Rotulo>
          <input className="input-field" maxLength={LIMITE_NOME} placeholder="Digite o nome" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="block">
          <Rotulo>Praça padrão (opcional)</Rotulo>
          <select className="input-field" value={praca} onChange={(e) => setPraca(e.target.value)}>
            <option value="">Sem praça</option>
            {PRACAS_SUGERIDAS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <Botao type="submit" tom="verde" disabled={salvando || !nome.trim()}>
          <Plus size={14} /> Adicionar Empreendimento
        </Botao>
      </form>

      {(erro || catalogo.erro) && <p className="rounded-md bg-status-danger/10 px-3 py-2 text-xs text-status-danger">{erro || catalogo.erro}</p>}

      {catalogo.loading ? (
        <p className="text-sm text-ink-muted">Carregando…</p>
      ) : catalogo.empreendimentos.length === 0 ? (
        <p className="text-sm text-ink-muted">Nenhum empreendimento ainda. Cadastre acima.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {catalogo.empreendimentos.map((e) => (
            <li key={e.id} data-empreendimento={e.nome} className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3 dark:border-white/10">
              <Interruptor ligado={e.ativo} desabilitado={salvando} rotulo={`${e.nome} ativo`} onChange={(ativo) => executar(() => catalogo.alterar(e.id, { ativo }))} />
              <div className="min-w-0 flex-1 basis-44">
                <p className={cn("break-words text-sm font-semibold", e.ativo ? "text-ink-primary dark:text-white" : "text-ink-muted")}>{e.nome}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                  <span
                    className={cn(
                      "badge",
                      e.origem === "planilha" ? "badge-alerta" : "border-transparent bg-brand-100 text-brand-900"
                    )}
                  >
                    {e.origem === "planilha" ? "Via planilha" : "Manual"}
                  </span>
                  {e.ativo ? "Ativo" : "Inativo"}
                </p>
              </div>
              <select
                aria-label={`Praça padrão de ${e.nome}`}
                className="input-field !w-auto"
                value={e.praca}
                disabled={salvando}
                onChange={(ev) => executar(() => catalogo.alterar(e.id, { praca: ev.target.value }))}
              >
                <option value="">Sem praça</option>
                {opcoesDePraca(e.praca).map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <Botao aria-label={`Excluir ${e.nome}`} disabled={salvando} onClick={() => setExcluindo(e)}>
                <Trash2 size={14} />
              </Botao>
            </li>
          ))}
        </ul>
      )}

      {excluindo && (
        <Modal titulo={`Excluir "${excluindo.nome}"?`} onClose={() => setExcluindo(null)}>
          <div className="flex flex-col gap-3 text-sm text-ink-secondary dark:text-white/70">
            {vinculados > 0 && (
              <p className="rounded-md bg-status-warning/10 p-3 text-status-warning">
                Atenção: ainda há {vinculados} colaborador(es) vinculado(s) a este empreendimento. O vínculo continua no cadastro até você alterá-lo.
              </p>
            )}
            <p>
              Ele sai do catálogo e dos seletores. Para só tirar dos seletores, desmarque em vez de
              excluir.
            </p>
            <div className="flex justify-end gap-2">
              <Botao onClick={() => setExcluindo(null)}>Cancelar</Botao>
              <Botao
                tom="perigo"
                disabled={salvando}
                onClick={async () => {
                  await executar(() => catalogo.excluir(excluindo.id));
                  setExcluindo(null);
                }}
              >
                Excluir
              </Botao>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
