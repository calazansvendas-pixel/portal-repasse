// Tipos centrais do domínio do Portal de Repasse.
import type { CargoId, MapaPermissoes, PermissoesParciais, StatusConta } from "@/lib/auth/cargos";
import type { MapaMenus, MenusParciais } from "@/lib/auth/menus";

// Perfil operacional do portal (o que as regras do Firestore leem). O cargo oficial fica em
// UserProfile.cargo (ver lib/auth/cargos.ts).
export type Role = "gerencia" | "coordenador" | "analista" | "assistente" | "corretor";

export interface UserProfile {
  uid: string;
  nome: string;
  email: string;
  role: Role;
  // Preenchido apenas para role === "assistente": uma das PRACAS_OFICIAIS (lib/pracas.ts).
  praca?: string;
  ativo: boolean;
  criadoEm: string; // ISO date
  // Campos da padronização Morar — todos opcionais: perfis antigos não os têm. Cadastros ainda
  // "pendente" não têm `role` (e têm ativo: false), por isso não recebem nenhum acesso.
  cargo?: CargoId;
  cargoPretendido?: CargoId;
  status?: StatusConta;
  recusado?: boolean;
  imobiliaria?: string;
  superiorId?: string | null;
  superiorEmail?: string | null;
  superiorNome?: string | null;
  superiorCargo?: string | null;
  permissoesIndividuais?: PermissoesParciais;
  permissoesEfetivas?: MapaPermissoes;
  /** Chaves de menu ligadas/desligadas só para esta pessoa (prevalecem sobre o cargo). */
  menusPermitidos?: MenusParciais;
  /** Menus que valem agora, gravados pelo painel (cargo + individual + requisitos). */
  menusEfetivos?: MapaMenus;
  /** Praças e empreendimentos em que a pessoa atua: registrados no cadastro. */
  pracasAtuacao?: string[];
  produtosAtuacao?: string[];
}

export const ROLE_LABEL: Record<Role, string> = {
  gerencia: "Gerência",
  coordenador: "Coordenador",
  analista: "Analista",
  assistente: "Assistente Regional",
  corretor: "Corretor",
};

/** Limite do texto registrado: acima disso o envio é recusado, nunca cortado. */
export const LIMITE_MENSAGEM = 8000;

/** Uma mensagem que alguém marcou como enviada ao corretor. Só com acréscimo: nada é editado. */
export interface MensagemEnviada {
  id: string;
  /** O texto exato da caixa no momento do clique, com as edições feitas à mão. */
  texto: string;
  enviadoPorUid: string;
  enviadoPorNome: string;
  /** Data e hora em ISO. */
  enviadoEm: string;
  etapa: { codigo: string; nome: string };
  imobiliaria: string;
  cliente: string;
}
