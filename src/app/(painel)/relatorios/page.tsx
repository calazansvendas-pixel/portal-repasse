"use client";

import { useMemo, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Botao } from "@/components/admin/ui";
import { Numeros } from "@/components/importacao/Numeros";
import { Topbar } from "@/components/layout/Topbar";
import { useRelatorio } from "@/lib/hooks/useKanban";
import {
  compararLotes,
  distribuicaoUnica,
  filtrarPastas,
  pastasEmVariasAbas,
  resumoPorAba,
  type ContagemPor,
  type LoteDoRelatorio,
  type MovimentoDaPasta,
} from "@/lib/kanban/relatorios";
import { cn } from "@/lib/utils/cn";

const DATA_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const rotuloDoLote = (l: LoteDoRelatorio) => `${DATA_HORA.format(new Date(l.dataHoraImportacao))} · ${l.nomeArquivo}`;
const LINHAS_POR_LISTA = 100;

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="surface-card overflow-hidden">
      <h2 className="card-header section-label">{titulo}</h2>
      <div className="flex flex-col gap-4 p-4 sm:p-5">{children}</div>
    </section>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-ink-secondary dark:text-white/70 sm:min-w-[180px]">
      {rotulo}
      {children}
    </label>
  );
}

const Vazio = ({ children }: { children: ReactNode }) => <p className="text-sm text-ink-muted">{children}</p>;

const Celula = ({ children, className }: { children: ReactNode; className?: string }) => <td className={cn("px-3 py-2", className)}>{children}</td>;

function Tabela({ colunas, children, larguraMinima = 560 }: { colunas: string[]; children: ReactNode; larguraMinima?: number }) {
  return (
    <div className="max-h-[480px] overflow-auto rounded-[8px] border border-morar-border dark:border-white/10">
      <table className="w-full text-left text-xs" style={{ minWidth: larguraMinima }}>
        <thead className="sticky top-0 bg-morar-panel text-ink-secondary dark:bg-[#1B1E17] dark:text-white/70">
          <tr>
            {colunas.map((c) => (
              <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-ink-primary dark:text-white/90">{children}</tbody>
      </table>
    </div>
  );
}

function Contagens({ titulo, itens }: { titulo: string; itens: ContagemPor[] }) {
  const maior = Math.max(1, ...itens.map((i) => i.total));
  return (
    <div className="min-w-0 rounded-[8px] border border-morar-divider p-3 dark:border-white/10">
      <h3 className="section-label mb-2">{titulo}</h3>
      {itens.length === 0 ? (
        <Vazio>Sem pastas.</Vazio>
      ) : (
        <ul className="flex max-h-[360px] flex-col gap-1.5 overflow-auto">
          {itens.map((i) => (
            <li key={i.chave} className="text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 break-words">{i.chave}</span>
                <b className="tabular-nums text-morar-primary dark:text-brand-300">{i.total}</b>
              </div>
              <div className="mt-0.5 h-1.5 rounded-full bg-morar-tint dark:bg-white/10">
                <div className="h-1.5 rounded-full bg-morar-support" style={{ width: `${(i.total / maior) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ListaDeMovimentos({ titulo, itens, mostrarEtapas }: { titulo: string; itens: MovimentoDaPasta[]; mostrarEtapas: boolean }) {
  return (
    <details className="rounded-[8px] border border-morar-divider dark:border-white/10">
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-ink-primary dark:text-white">
        {titulo}
        <span className="badge bg-morar-tint text-morar-primary tabular-nums dark:bg-white/10 dark:text-brand-300">{itens.length}</span>
      </summary>
      <div className="border-t border-morar-divider p-2 dark:border-white/10">
        {itens.length === 0 ? (
          <Vazio>Nenhuma pasta.</Vazio>
        ) : (
          <>
            <ul className="flex max-h-[320px] flex-col gap-1 overflow-auto text-xs">
              {itens.slice(0, LINHAS_POR_LISTA).map((m) => (
                <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-1 py-1">
                  <span className="min-w-0 break-words">
                    <b>{m.cliente}</b> {m.numero && <span className="text-ink-muted">· {m.numero}</span>}
                  </span>
                  {mostrarEtapas && (
                    <span className="whitespace-nowrap tabular-nums text-ink-secondary dark:text-white/70">
                      {m.de ?? "—"} → {m.para ?? "—"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {itens.length > LINHAS_POR_LISTA && <p className="mt-1 px-1 text-xs text-ink-muted">Mostrando {LINHAS_POR_LISTA} de {itens.length}.</p>}
          </>
        )}
      </div>
    </details>
  );
}

export default function RelatoriosPage() {
  const { dados, erro, carregando, recarregar } = useRelatorio();
  const [loteDaAba, setLoteDaAba] = useState("");
  const [filtros, setFiltros] = useState({ aba: "", praca: "", responsavel: "" });
  const [escolha, setEscolha] = useState({ anterior: "", nova: "" });

  const lotes = useMemo(() => dados?.lotes ?? [], [dados]);
  const pastas = useMemo(() => dados?.pastas ?? [], [dados]);

  // Padrões: o lote mais recente que registrou as abas; e os dois últimos lotes para comparar.
  const idDaAba = loteDaAba || (lotes.find((l) => l.abas?.length) ?? lotes[0])?.importId || "";
  const loteDaAbaAtual = lotes.find((l) => l.importId === idDaAba);
  const idNova = escolha.nova || lotes[0]?.importId || "";
  const idAnterior = escolha.anterior || lotes.find((l) => l.importId !== idNova)?.importId || "";

  const porAba = useMemo(() => resumoPorAba(loteDaAbaAtual, pastas), [loteDaAbaAtual, pastas]);
  const variasAbas = useMemo(() => pastasEmVariasAbas(pastas), [pastas]);
  const filtradas = useMemo(() => filtrarPastas(variasAbas, filtros), [variasAbas, filtros]);
  const unica = useMemo(() => distribuicaoUnica(pastas), [pastas]);
  const comparativo = useMemo(() => (idAnterior && idNova && idAnterior !== idNova ? compararLotes(pastas, idAnterior, idNova) : null), [pastas, idAnterior, idNova]);

  const opcoes = (valores: string[]) => [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const abasDisponiveis = opcoes(variasAbas.flatMap((p) => p.abas));
  const pracas = opcoes(variasAbas.map((p) => p.praca));
  const responsaveis = opcoes(variasAbas.map((p) => p.responsavel));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Topbar titulo="Relatórios" />

      {erro && (
        <p role="alert" className="rounded-md border border-status-danger/30 bg-status-danger/10 p-3 text-sm text-status-danger">
          {erro}
        </p>
      )}

      {!dados && !erro && <p className="surface-card p-4 text-sm text-ink-muted">Carregando o relatório…</p>}

      {dados && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-secondary dark:text-white/70">
              {lotes.length} {lotes.length === 1 ? "planilha importada" : "planilhas importadas"} · {pastas.length} {pastas.length === 1 ? "pasta" : "pastas"} no quadro
            </p>
            <Botao tom="editar" onClick={recarregar} disabled={carregando}>
              <RefreshCw size={14} className={cn(carregando && "animate-spin")} /> {carregando ? "Atualizando…" : "Atualizar"}
            </Botao>
          </div>

          <Bloco titulo="Resumo por aba">
            {lotes.length === 0 ? (
              <Vazio>Nenhuma planilha foi importada ainda.</Vazio>
            ) : (
              <>
                <Campo rotulo="Planilha">
                  <select className="input-field" value={idDaAba} onChange={(e) => setLoteDaAba(e.target.value)}>
                    {lotes.map((l) => (
                      <option key={l.importId} value={l.importId}>
                        {rotuloDoLote(l)}
                      </option>
                    ))}
                  </select>
                </Campo>
                {loteDaAbaAtual?.linhasBrutas !== undefined && (
                  <Numeros
                    itens={[
                      ["Abas", loteDaAbaAtual.abas?.length ?? 0],
                      ["Linhas brutas", loteDaAbaAtual.linhasBrutas],
                      ["Pastas únicas", loteDaAbaAtual.pastasUnicas ?? 0],
                      ["Repetidas entre abas", loteDaAbaAtual.repetidasEntreAbas ?? 0],
                    ]}
                  />
                )}
                {porAba.length === 0 ? (
                  <Vazio>Esta planilha foi importada antes de o portal guardar as abas: não há detalhe por aba.</Vazio>
                ) : (
                  <Tabela colunas={["Aba", "Linhas", "Pastas", "Permanecem na etapa", "Já em outra etapa"]}>
                    {porAba.map((a) => (
                      <tr key={a.aba} className="border-t border-morar-divider dark:border-white/10">
                        <Celula className="whitespace-nowrap font-semibold tabular-nums">{a.aba}</Celula>
                        <Celula className="tabular-nums">{a.linhas === null ? "—" : a.linhas}</Celula>
                        <Celula className="tabular-nums">{a.pastas}</Celula>
                        <Celula className="tabular-nums">{a.permanecem ?? "—"}</Celula>
                        <Celula className="tabular-nums">{a.jaEmOutra ?? "—"}</Celula>
                      </tr>
                    ))}
                  </Tabela>
                )}
                <p className="text-xs text-ink-muted">
                  “Permanecem” são as pastas da aba que ainda estão nessa etapa hoje; “Já em outra etapa”, as que andaram depois. Aba sem linhas aparece com 0.
                </p>
              </>
            )}
          </Bloco>

          <Bloco titulo="Pastas que aparecem em múltiplas abas">
            {variasAbas.length === 0 ? (
              <Vazio>Nenhuma pasta apareceu em mais de uma aba na última planilha que trouxe abas.</Vazio>
            ) : (
              <>
                <div className="flex flex-wrap gap-3">
                  <Campo rotulo="Aba">
                    <select className="input-field" value={filtros.aba} onChange={(e) => setFiltros({ ...filtros, aba: e.target.value })}>
                      <option value="">Todas</option>
                      {abasDisponiveis.map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  </Campo>
                  <Campo rotulo="Praça">
                    <select className="input-field" value={filtros.praca} onChange={(e) => setFiltros({ ...filtros, praca: e.target.value })}>
                      <option value="">Todas</option>
                      {pracas.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </Campo>
                  <Campo rotulo="Responsável">
                    <select className="input-field" value={filtros.responsavel} onChange={(e) => setFiltros({ ...filtros, responsavel: e.target.value })}>
                      <option value="">Todos</option>
                      {responsaveis.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </Campo>
                </div>
                <p className="text-xs text-ink-secondary dark:text-white/70">
                  {filtradas.length} de {variasAbas.length} {variasAbas.length === 1 ? "pasta" : "pastas"}.
                </p>
                <Tabela colunas={["Número", "1º Proponente", "Praça", "Empreendimento", "Abas em que apareceu", "Etapa atual"]} larguraMinima={760}>
                  {filtradas.map((p) => (
                    <tr key={p.id} className="border-t border-morar-divider align-top dark:border-white/10">
                      <Celula className="whitespace-nowrap tabular-nums">{p.numero || "—"}</Celula>
                      <Celula className="font-medium">{p.cliente}</Celula>
                      <Celula>{p.praca || "—"}</Celula>
                      <Celula>{p.empreendimento || "—"}</Celula>
                      <Celula className="whitespace-nowrap tabular-nums">{p.abas.join(", ")}</Celula>
                      <Celula className="whitespace-nowrap font-semibold tabular-nums">{p.etapaAtual}</Celula>
                    </tr>
                  ))}
                </Tabela>
              </>
            )}
          </Bloco>

          <Bloco titulo="Distribuição única atual">
            <p className="text-xs text-ink-secondary dark:text-white/70">
              {unica.total} {unica.total === 1 ? "pasta única" : "pastas únicas"}, sem dupla contagem: quem apareceu em várias abas vale uma vez, na etapa em que está hoje.
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <Contagens titulo="Etapa do processo" itens={unica.porEtapa} />
              <Contagens titulo="Cidade do empreendimento" itens={unica.porCidade} />
              <Contagens titulo="Responsável" itens={unica.porResponsavel} />
            </div>
          </Bloco>

          <Bloco titulo="Comparativo entre importações">
            {lotes.length < 2 ? (
              <Vazio>O comparativo aparece quando houver mais de uma planilha importada.</Vazio>
            ) : (
              <>
                <div className="flex flex-wrap gap-3">
                  <Campo rotulo="Planilha anterior">
                    <select className="input-field" value={idAnterior} onChange={(e) => setEscolha({ anterior: e.target.value, nova: idNova })}>
                      {lotes.map((l) => (
                        <option key={l.importId} value={l.importId}>
                          {rotuloDoLote(l)}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo rotulo="Planilha mais nova">
                    <select className="input-field" value={idNova} onChange={(e) => setEscolha({ anterior: idAnterior, nova: e.target.value })}>
                      {lotes.map((l) => (
                        <option key={l.importId} value={l.importId}>
                          {rotuloDoLote(l)}
                        </option>
                      ))}
                    </select>
                  </Campo>
                </div>
                {!comparativo ? (
                  <Vazio>Escolha duas planilhas diferentes.</Vazio>
                ) : (
                  <>
                    <Numeros
                      itens={[
                        ["Pastas novas", comparativo.novas.length],
                        ["Mudaram de etapa", comparativo.mudaramDeEtapa.length],
                        ["Saíram (não vieram na nova)", comparativo.sairam.length],
                        ["Seguem na mesma etapa", comparativo.mantidas],
                      ]}
                    />
                    <div className="flex flex-col gap-2">
                      <ListaDeMovimentos titulo="Pastas novas" itens={comparativo.novas} mostrarEtapas={false} />
                      <ListaDeMovimentos titulo="Mudaram de etapa" itens={comparativo.mudaramDeEtapa} mostrarEtapas />
                      <ListaDeMovimentos titulo="Saíram" itens={comparativo.sairam} mostrarEtapas={false} />
                    </div>
                  </>
                )}
              </>
            )}
          </Bloco>
        </>
      )}
    </div>
  );
}
