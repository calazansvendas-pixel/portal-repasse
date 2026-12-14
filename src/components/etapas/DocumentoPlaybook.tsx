import { Fragment } from "react";
import type { Playbook } from "@/lib/etapas/playbook";

/** *negrito* do WhatsApp em negrito na tela. */
const comNegrito = (texto: string) =>
  texto.split(/\*([^*\n]+)\*/).map((parte, i) => (i % 2 ? <strong key={i} className="font-semibold">{parte}</strong> : <Fragment key={i}>{parte}</Fragment>));

const TITULO = "font-display break-after-avoid text-sm font-bold uppercase tracking-wide text-morar-primary";

/** O relatório em si. Sempre claro: é uma folha, na tela e no papel. */
export function DocumentoPlaybook({ playbook }: { playbook: Playbook }) {
  return (
    <article className="flex flex-col gap-5 rounded-md bg-white p-3 text-[13px] leading-relaxed text-[#252B27] sm:p-4 print:p-0 print:text-[11pt]">
      <header className="border-b-2 border-morar-primary pb-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-morar-support">Morar Construtora · Portal de Repasse</p>
        <h1 className="font-display text-xl font-bold text-morar-primary">Playbook da Equipe: a passagem de bastão</h1>
        <p className="text-xs text-[#626A65]">Emitido em {playbook.emitidoEm}. Reflete as regras salvas nesse momento.</p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className={TITULO}>Por que este playbook</h2>
        {playbook.abertura.map((p) => (
          <p key={p}>{comNegrito(p)}</p>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={TITULO}>Quadro de Comando atual</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 print:grid-cols-2">
          {playbook.comando.map((c) => (
            <div key={c.nome} className="break-inside-avoid rounded-md border border-morar-border bg-morar-soft p-3">
              <p className="font-bold text-morar-primary">{c.nome}</p>
              <p className="break-words">{c.etapas.join("; ") || "Sem etapa sob sua liderança hoje."}</p>
              {c.alertas.length > 0 && <p className="mt-1 break-words text-xs text-[#626A65]">Recebe alerta de: {c.alertas.join("; ")}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className={TITULO}>A história da esteira, etapa por etapa</h2>
        {playbook.etapas.map((e) => (
          // Cada etapa inteira na mesma página, quando cabe.
          <div key={e.codigo} className="break-inside-avoid rounded-md border border-morar-border p-3">
            <h3 className="font-display mb-2 font-bold text-morar-primary">{e.titulo}</h3>
            <div className="flex flex-col gap-1.5">
              {e.narrativa.map((p, i) => (
                <p key={i} className="whitespace-pre-line break-words">
                  {comNegrito(p)}
                </p>
              ))}
            </div>
            {e.fichas.map((f, i) => (
              <div key={i} className="mt-3 rounded-md border border-morar-divider bg-morar-panel p-3 text-xs print:text-[9pt]">
                <p className="mb-1 font-bold uppercase tracking-wide text-morar-support">Ficha do card · {f.rotulo}</p>
                <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 print:grid-cols-2">
                  {f.linhas.map(([rotulo, valor]) => (
                    <div key={rotulo} className="flex gap-1">
                      <dt className="shrink-0 font-semibold">{rotulo}:</dt>
                      <dd className="min-w-0 break-words">{valor}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 font-semibold">Regra do Gestor</p>
                <p className="whitespace-pre-wrap break-words">{f.regraDoGestor}</p>
                {f.mensagens.map((m) => (
                  <Fragment key={m.nome}>
                    <p className="mt-2 font-semibold">Modelo de mensagem ({m.nome})</p>
                    <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                  </Fragment>
                ))}
              </div>
            ))}
          </div>
        ))}
      </section>
    </article>
  );
}
