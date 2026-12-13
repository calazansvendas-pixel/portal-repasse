// Feriados descontados na contagem de dias úteis. A lista em uso é a do banco (editada no Painel do
// Administrador); a daqui só a inicia. Módulo puro.
export interface Feriado {
  /** YYYY-MM-DD */
  data: string;
  nome: string;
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

export const datasDosFeriados = (lista: Feriado[]): ReadonlySet<string> => new Set(lista.map((f) => f.data));

/** null = data que não existe no calendário ou sem nome. */
export function lerFeriado(bruto: unknown): Feriado | null {
  const { data, nome } = (bruto ?? {}) as Record<string, unknown>;
  if (typeof data !== "string" || typeof nome !== "string" || !nome.trim()) return null;
  if (!/^20\d\d-\d\d-\d\d$/.test(data)) return null;
  const lida = new Date(`${data}T12:00:00Z`);
  if (Number.isNaN(lida.getTime()) || lida.toISOString().slice(0, 10) !== data) return null;
  return { data, nome: nome.trim().slice(0, 80) };
}
