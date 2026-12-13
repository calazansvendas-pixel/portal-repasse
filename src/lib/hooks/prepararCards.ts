// A importação marca os cards; a tela pede o processamento em lotes curtos, para nenhuma requisição
// estourar o tempo do servidor.
import type { ResultadoDaFila } from "@/lib/server/iaCards";

const LOTE = 6;
const ESPERA_DO_LIMITE_MS = 60_000;

export async function prepararCards(
  chamar: (caminho: string, method: string, corpo?: object) => Promise<unknown>,
  ids: string[],
  andamento: (preparadas: number) => void = () => {}
): Promise<number> {
  const fila = [...ids];
  let preparadas = 0;
  let pausas = 0;
  while (fila.length) {
    let r: ResultadoDaFila;
    try {
      r = (await chamar("/ia", "POST", { ids: fila.splice(0, LOTE) })) as ResultadoDaFila;
    } catch {
      break; // O que faltou segue marcado e é retomado na próxima abertura da fila.
    }
    preparadas += r.preparadas;
    andamento(preparadas);
    fila.push(...r.repetir);
    if (r.limite) {
      if (++pausas > 5) break;
      await new Promise((ok) => setTimeout(ok, ESPERA_DO_LIMITE_MS));
    }
  }
  return preparadas;
}
