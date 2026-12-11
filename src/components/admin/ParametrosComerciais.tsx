"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Botao, Rotulo } from "@/components/admin/ui";
import { AvisoParametros } from "@/components/ui/AvisoParametros";
import { salvarParametros, useParametros } from "@/lib/hooks/useParametros";
import { lerParametros, ROTULOS_PARAMETROS, type ChaveParametro } from "@/lib/parametros";

/** Valores comerciais de referência. Vale para todos assim que salva. */
export function ParametrosComerciais({ autor }: { autor: string }) {
  const { parametros, carregando, erro } = useParametros();
  const pronto = !carregando && !erro;
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const chaves = Object.keys(ROTULOS_PARAMETROS) as ChaveParametro[];

  // Os campos só recebem o que veio do banco: nunca os padrões de fábrica.
  useEffect(() => {
    if (pronto) setCampos(Object.fromEntries(Object.entries(parametros).map(([k, v]) => [k, String(v)])));
  }, [parametros, pronto]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!pronto) return;
    const numeros = Object.fromEntries(chaves.map((k) => [k, campos[k]?.trim() ? Number(campos[k].replace(",", ".")) : NaN]));
    if (chaves.some((k) => !Number.isFinite(numeros[k]) || numeros[k] < 0)) {
      return setEstado({ ok: false, texto: "Preencha todos os campos com números positivos." });
    }
    setSalvando(true);
    try {
      await salvarParametros(lerParametros(numeros), autor);
      setEstado({ ok: true, texto: "Parâmetros salvos." });
    } catch {
      setEstado({ ok: false, texto: "Não foi possível salvar. Confira sua permissão e a conexão." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} noValidate>
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
        {chaves.map((k) => (
          <label key={k} className="block">
            <Rotulo>{ROTULOS_PARAMETROS[k]}</Rotulo>
            <input
              inputMode="decimal"
              className="input-field disabled:opacity-60"
              disabled={!pronto}
              value={campos[k] ?? ""}
              onChange={(e) => {
                setCampos((c) => ({ ...c, [k]: e.target.value }));
                setEstado(null);
              }}
            />
          </label>
        ))}
      </div>
      <div className="card-footer flex flex-wrap items-center justify-end gap-3">
        <div className="mr-auto">
          <AvisoParametros carregando={carregando} erro={erro} />
        </div>
        {estado && <p className={estado.ok ? "text-xs text-status-success" : "text-xs text-status-danger"}>{estado.texto}</p>}
        <Botao type="submit" tom="verde" disabled={salvando || !pronto}>
          {salvando ? "Salvando…" : "Salvar parâmetros"}
        </Botao>
      </div>
    </form>
  );
}
