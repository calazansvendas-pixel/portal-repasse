// Lista oficial de praças: única fonte para os seletores do painel e das 26 etapas.
export const PRACAS_OFICIAIS = ["Serra", "Vila Velha", "Vitória", "Jardim Camburi"];

export const ehPracaOficial = (valor: unknown): valor is string => typeof valor === "string" && PRACAS_OFICIAIS.includes(valor);

/** Praça que é bairro de outra cidade: vale o calendário do município. */
const BAIRRO_DE: Record<string, string> = { "Jardim Camburi": "Vitória" };

/** As praças oficiais que são municípios. */
export const MUNICIPIOS = PRACAS_OFICIAIS.filter((p) => !BAIRRO_DE[p]);

const semAcento = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** O município de uma praça, sem depender de acento ou maiúscula. "" = não identificado. */
export function municipioDaPraca(praca: string): string {
  const alvo = semAcento(praca);
  const oficial = PRACAS_OFICIAIS.find((p) => semAcento(p) === alvo);
  return oficial ? (BAIRRO_DE[oficial] ?? oficial) : "";
}
