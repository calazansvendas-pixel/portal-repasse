"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Botao, Rotulo } from "@/components/admin/ui";
import { useAuth } from "@/lib/auth/AuthContext";
import { abrangenciaDe, TODAS, type Feriado } from "@/lib/kanban/feriados";
import { MUNICIPIOS } from "@/lib/pracas";

const DIA = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });

/** Datas que não contam como dia útil. Cada inclusão ou remoção grava na hora. */
export function Feriados() {
  const { firebaseUser } = useAuth();
  const [feriados, setFeriados] = useState<Feriado[] | null>(null);
  const [data, setData] = useState("");
  const [nome, setNome] = useState("");
  const [abrangencia, setAbrangencia] = useState(TODAS);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  /** true = gravou (ou leu). */
  const chamar = useCallback(
    async (method: "GET" | "POST" | "DELETE", corpo?: object) => {
      if (!firebaseUser) return false;
      setOcupado(true);
      try {
        const res = await fetch("/api/admin/feriados", {
          method,
          cache: "no-store",
          headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
          body: corpo ? JSON.stringify(corpo) : undefined,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json) throw new Error(json?.erro ?? `Falha na solicitação (HTTP ${res.status}).`);
        setFeriados(json.feriados);
        setErro(null);
        return true;
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
        return false;
      } finally {
        setOcupado(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    chamar("GET");
  }, [chamar]);

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (await chamar("POST", { data, nome, abrangencia })) {
      setData("");
      setNome("");
      setAbrangencia(TODAS);
    }
  }

  return (
    <div>
      <form onSubmit={adicionar} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:items-end sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.6fr)_auto]">
        <label className="block min-w-0">
          <Rotulo>Data</Rotulo>
          <input type="date" required className="input-field" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        <label className="block min-w-0">
          <Rotulo>Nome</Rotulo>
          <input required maxLength={80} className="input-field" placeholder="Ex.: Aniversário de Vitória, emenda" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="block min-w-0">
          <Rotulo>Abrangência / Praça</Rotulo>
          <select className="input-field" value={abrangencia} onChange={(e) => setAbrangencia(e.target.value)}>
            <option value={TODAS}>Todas as praças (Nacional / Estadual)</option>
            {MUNICIPIOS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <Botao type="submit" tom="verde" disabled={ocupado || !data || !nome.trim()}>
          Adicionar
        </Botao>
      </form>

      {erro && (
        <p role="alert" className="px-4 pb-3 text-sm text-status-danger sm:px-5">
          {erro}
        </p>
      )}

      {!feriados ? (
        !erro && <p className="px-4 pb-4 text-sm text-ink-muted sm:px-5">Carregando…</p>
      ) : !feriados.length ? (
        <p className="px-4 pb-4 text-sm text-ink-muted sm:px-5">Nenhum feriado cadastrado: só sábados e domingos são descontados.</p>
      ) : (
        <ul className="max-h-96 divide-y divide-morar-divider overflow-y-auto border-t border-morar-divider dark:divide-white/10 dark:border-white/10">
          {feriados.map((f) => (
            <li key={`${f.data}:${abrangenciaDe(f)}`} className="flex items-center justify-between gap-3 px-4 py-2 sm:px-5">
              <span className="min-w-0 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="break-words font-medium text-ink-primary dark:text-white">{f.nome}</span>
                  <span className="badge bg-morar-tint text-morar-primary dark:bg-white/10 dark:text-white">{abrangenciaDe(f) === TODAS ? "Todas" : f.abrangencia}</span>
                </span>
                <span className="block text-xs text-ink-muted">{DIA.format(new Date(`${f.data}T12:00:00Z`))}</span>
              </span>
              <Botao tom="editar" className="shrink-0 px-3" disabled={ocupado} onClick={() => chamar("DELETE", { data: f.data, abrangencia: abrangenciaDe(f) })} aria-label={`Remover ${f.nome} (${abrangenciaDe(f) === TODAS ? "todas as praças" : f.abrangencia})`}>
                <Trash2 size={16} strokeWidth={1.75} />
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
