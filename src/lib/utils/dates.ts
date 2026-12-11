import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

export function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  try {
    return format(parseISO(isoDate), "dd/MM/yyyy", { locale: ptBR });
  } catch {
    return "—";
  }
}

export function formatDateTimeBR(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) return "—";
  try {
    return format(parseISO(isoDateTime), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
  } catch {
    return "—";
  }
}

export function hojeISO(): string {
  return format(new Date(), "yyyy-MM-dd");
}
