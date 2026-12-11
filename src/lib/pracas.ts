// Lista oficial de praças: única fonte para os seletores do painel e das 26 etapas.
export const PRACAS_OFICIAIS = ["Serra", "Vila Velha", "Vitória", "Jardim Camburi"];

export const ehPracaOficial = (valor: unknown): valor is string => typeof valor === "string" && PRACAS_OFICIAIS.includes(valor);
