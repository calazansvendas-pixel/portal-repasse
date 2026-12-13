// Dias úteis: segunda a sexta, no calendário de São Paulo. Sábado e domingo nunca contam; feriados
// ainda não são descontados. Módulo puro.
const DIA = 24 * 3600_000;
/** O Brasil está sem horário de verão: São Paulo é sempre UTC−3. */
const FUSO = 3 * 3600_000;

/** Número do dia no calendário local. */
const dia = (data: Date) => Math.floor((data.getTime() - FUSO) / DIA);
/** 1970-01-01 (dia 0) foi uma quinta-feira. */
const util = (n: number) => {
  const semana = (((n + 4) % 7) + 7) % 7;
  return semana !== 0 && semana !== 6;
};

/** A mesma hora, `dias` dias úteis depois de `inicio`. */
export function somarDiasUteis(inicio: string, dias: number): string {
  let data = new Date(inicio).getTime();
  for (let faltam = dias; faltam > 0; ) {
    data += DIA;
    if (util(dia(new Date(data)))) faltam--;
  }
  return new Date(data).toISOString();
}

/** Dias úteis depois da data de `inicio` até a data de `fim`, inclusive. De sexta a segunda = 1. */
export function diasUteisEntre(inicio: string | Date, fim: Date): number {
  let total = 0;
  for (let n = dia(new Date(inicio)) + 1; n <= dia(fim); n++) if (util(n)) total++;
  return total;
}
