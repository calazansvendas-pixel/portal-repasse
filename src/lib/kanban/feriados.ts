// Feriados descontados na contagem de dias úteis. A lista em uso é a do banco (editada no Painel do
// Administrador); a daqui só a inicia. Módulo puro.
import { municipioDaPraca } from "@/lib/pracas";

/** Vale para qualquer praça: nacionais, estaduais e registros sem o campo. */
export const TODAS = "TODAS";

export interface Feriado {
  /** YYYY-MM-DD */
  data: string;
  nome: string;
  /** "TODAS" ou um município de `MUNICIPIOS`. Ausente = "TODAS". */
  abrangencia?: string;
}

const NACIONAIS: [string, string][] = [
  ["01-01", "Confraternização Universal"],
  ["04-21", "Tiradentes"],
  ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência do Brasil"],
  ["10-12", "Nossa Senhora Aparecida"],
  ["11-02", "Finados"],
  ["11-15", "Proclamação da República"],
  ["11-20", "Consciência Negra"],
  ["12-25", "Natal"],
];

// Os que mudam com a Páscoa: Sexta-feira Santa e, no Espírito Santo, Nossa Senhora da Penha
// (a segunda-feira oito dias depois da Páscoa).
const MOVEIS: Record<string, [string, string]> = { "2026": ["2026-04-03", "2026-04-13"], "2027": ["2027-03-26", "2027-04-05"] };

export const ordenarFeriados = (lista: Feriado[]) => [...lista].sort((a, b) => a.data.localeCompare(b.data));

export const FERIADOS_PADRAO: Feriado[] = ordenarFeriados(
  Object.entries(MOVEIS).flatMap(([ano, [santa, penha]]) => [
    ...NACIONAIS.map(([dia, nome]) => ({ data: `${ano}-${dia}`, nome })),
    { data: santa, nome: "Sexta-feira Santa" },
    { data: penha, nome: "Nossa Senhora da Penha (ES)" },
  ])
);

export const abrangenciaDe = (f: Pick<Feriado, "abrangencia">) => f.abrangencia || TODAS;

/** As datas que valem para a praça. Sem praça identificada, só as de "TODAS". */
export function datasDosFeriados(lista: Feriado[], praca = ""): ReadonlySet<string> {
  const municipio = municipioDaPraca(praca);
  return new Set(
    lista.filter((f) => abrangenciaDe(f) === TODAS || (!!municipio && municipioDaPraca(abrangenciaDe(f)) === municipio)).map((f) => f.data)
  );
}

/** null = data que não existe no calendário, sem nome ou com abrangência desconhecida. */
export function lerFeriado(bruto: unknown): Feriado | null {
  const { data, nome, abrangencia } = (bruto ?? {}) as Record<string, unknown>;
  if (typeof data !== "string" || typeof nome !== "string" || !nome.trim()) return null;
  if (!/^20\d\d-\d\d-\d\d$/.test(data)) return null;
  const lida = new Date(`${data}T12:00:00Z`);
  if (Number.isNaN(lida.getTime()) || lida.toISOString().slice(0, 10) !== data) return null;
  const escopo = String(abrangencia || TODAS);
  const onde = escopo.toUpperCase() === TODAS ? TODAS : municipioDaPraca(escopo);
  if (!onde) return null;
  return { data, nome: nome.trim().slice(0, 80), abrangencia: onde };
}
