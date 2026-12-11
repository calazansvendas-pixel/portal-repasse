// Catálogo de empreendimentos / produtos. Módulo puro: usado pela interface e pelo servidor.
import { normalize } from "@/lib/utils/texto";

export type OrigemEmpreendimento = "manual" | "planilha";

export interface Empreendimento {
  id: string;
  nome: string;
  /** Praça padrão (informativa); "" = não definida. */
  praca: string;
  /** Desmarcado some dos seletores, mas o cadastro fica. */
  ativo: boolean;
  origem: OrigemEmpreendimento;
  criadoEm: string;
  criadoPorNome: string;
}

/** O que ainda aponta para um empreendimento (aviso antes de excluir). */
export interface VinculosEmpreendimento {
  colaboradores: number;
}

export type EmpreendimentoComVinculos = Empreendimento & { vinculos?: VinculosEmpreendimento };

export const PRACAS_SUGERIDAS = ["Vila Velha", "Serra", "Jardim Camburi", "Morada Vitória"];

export const LIMITE_NOME = 80;

export const limparNomeEmpreendimento = (nome: string) => nome.replace(/\s+/g, " ").trim().slice(0, LIMITE_NOME);

/** "  VISTA  dos Colibris " e "Vista dos Colibris" são o mesmo empreendimento. */
export const chaveEmpreendimento = (nome: string) => normalize(limparNomeEmpreendimento(nome));
