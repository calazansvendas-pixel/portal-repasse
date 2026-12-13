/** Minúsculas e sem acento, para comparar textos digitados. */
export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** CPF, CNPJ, e-mail e telefone que alguém tenha escrito num texto livre não são repassados. */
export const semDadosPessoais = (texto: string) =>
  texto
    .replace(/\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, "[documento]")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]")
    .replace(/(\(\d{2}\)\s?|\b\d{2}\s)?\b9?\d{4}-\d{4}\b|\(\d{2}\)\s?\d{8,9}/g, "[telefone]");
