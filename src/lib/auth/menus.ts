// Menus da barra lateral: lista oficial, quem enxerga cada um e qual rota cada um protege.
// Módulo puro: usado pela barra lateral, pelo guard das rotas, pelo Painel do Administrador e pela API.
//
// Precedência (da mais fraca para a mais forte):
//   1. padrão de fábrica, derivado do perfil operacional e das permissões da pessoa;
//   2. o que foi salvo para o cargo em "Editar Permissões do Cargo";
//   3. permissão individual ligada (quem recebeu "Usuários" vê o Painel do Administrador);
//   4. chave de menu individual do colaborador.
// Por cima de tudo: administração e gerência veem sempre todos; para os demais, nenhum menu abre sem
// o requisito da própria tela.
import {
  calcularPermissoes,
  ehCargo,
  ehGestao,
  type CargoId,
  type PermissaoId,
  type PermissoesPorCargo,
} from "./cargos";
import type { Role, UserProfile } from "@/lib/types";

/** Na ordem em que aparecem na barra lateral. */
export const MENUS = [
  { id: "fila_kanban", nome: "Fila Kanban", curto: "Ver Kanban", rota: "/fila-kanban" },
  { id: "importar_planilha", nome: "Importar Planilha", curto: "Importar Planilha", rota: "/importar-planilha" },
  { id: "relatorios", nome: "Relatórios", curto: "Ver Relatórios", rota: "/relatorios" },
  { id: "painel_admin", nome: "Painel do Administrador", curto: "Ver Painel Admin", rota: "/painel-administrador" },
  { id: "painel_etapas", nome: "Painel das 26 Etapas", curto: "Ver 26 Etapas", rota: "/painel-administrador/26-etapas" },
] as const;

export type MenuId = (typeof MENUS)[number]["id"];
export type MapaMenus = Record<MenuId, boolean>;
export type MenusParciais = Partial<MapaMenus>;
export type MenusPorCargo = Partial<Record<CargoId, MenusParciais>>;

type Permissoes = Record<PermissaoId, boolean>;

export interface BaseMenus {
  cargo?: string | null;
  role?: Role | null;
  email?: string | null;
  permissoesIndividuais?: UserProfile["permissoesIndividuais"];
  menusPermitidos?: MenusParciais | null;
}

/** Equipe interna: todos, menos corretor. */
const ehDaOperacao = (role: Role | null | undefined) => !!role && role !== "corretor";

/** Importar muda o quadro de todo mundo: fica com quem acompanha a operação. */
const podeImportar = (role: Role | null | undefined) => role === "gerencia" || role === "coordenador" || role === "analista";

/** Requisito da própria tela. Sem ele o menu abriria uma página vazia ou expor dados indevidos. */
export function motivoIndisponivel(menu: MenuId, role: Role | null | undefined, permissoes: Permissoes): string | null {
  if (menu === "painel_admin") return permissoes.gerenciarUsuarios ? null : 'Precisa da permissão "Usuários"';
  if (menu === "fila_kanban") return ehDaOperacao(role) ? null : "Só para a equipe interna";
  if (menu === "importar_planilha") return podeImportar(role) ? null : "Só para Gerência, Coordenação e Análise";
  // O relatório compara as planilhas importadas: fica com quem as importa.
  if (menu === "relatorios") return podeImportar(role) ? null : "Só para Gerência, Coordenação e Análise";
  return role === "gerencia" || role === "coordenador" ? null : "Só para Administração, Gerência e Coordenação";
}

function padraoDeFabrica(role: Role | null | undefined, permissoes: Permissoes): MapaMenus {
  return {
    fila_kanban: ehDaOperacao(role),
    importar_planilha: podeImportar(role),
    relatorios: podeImportar(role),
    painel_admin: permissoes.gerenciarUsuarios,
    painel_etapas: role === "gerencia" || role === "coordenador",
  };
}

/** Acesso garantido da gestão e requisito da tela, aplicados por último. */
function aplicarLimites(mapa: MapaMenus, p: BaseMenus, permissoes: Permissoes): MapaMenus {
  for (const { id } of MENUS) {
    if (ehGestao(p)) mapa[id] = true;
    else if (motivoIndisponivel(id, p.role, permissoes)) mapa[id] = false;
  }
  return mapa;
}

export function calcularMenus(
  p: BaseMenus,
  salvas: PermissoesPorCargo = {},
  menusSalvos: MenusPorCargo = {},
  permissoes: Permissoes = calcularPermissoes(p, salvas)
): MapaMenus {
  const mapa: MapaMenus = {
    ...padraoDeFabrica(p.role, permissoes),
    ...(ehCargo(p.cargo) ? menusSalvos[p.cargo] : {}),
  };
  const ligadas = p.permissoesIndividuais ?? {};
  if (ligadas.gerenciarUsuarios) mapa.painel_admin = true;
  Object.assign(mapa, p.menusPermitidos ?? {});
  return aplicarLimites(mapa, p, permissoes);
}

export type PerfilComMenus = BaseMenus & Pick<UserProfile, "permissoesEfetivas" | "menusEfetivos">;

/** Menus de quem está logado: o que o painel gravou no perfil ou, sem isso, o calculado. */
export function menusDoPerfil(p: PerfilComMenus): MapaMenus {
  const permissoes = { ...calcularPermissoes(p), ...p.permissoesEfetivas };
  const mapa = { ...calcularMenus(p, {}, {}, permissoes), ...p.menusEfetivos };
  return aplicarLimites(mapa, p, permissoes);
}

export const temMenu = (p: PerfilComMenus, menu: MenuId): boolean => menusDoPerfil(p)[menu];

export function menusVisiveis(p: PerfilComMenus) {
  const mapa = menusDoPerfil(p);
  return MENUS.filter((m) => mapa[m.id]);
}

/** Primeira rota liberada; null quando não há nenhum menu. */
export const primeiraRota = (p: PerfilComMenus): string | null => menusVisiveis(p)[0]?.rota ?? null;

/** Menu que protege um caminho: a rota mais específica vence (a das 26 etapas fica dentro da do admin). */
export function menuDaRota(caminho: string): (typeof MENUS)[number] | null {
  const candidatos = MENUS.filter((m) => caminho === m.rota || caminho.startsWith(`${m.rota}/`));
  return candidatos.sort((a, b) => b.rota.length - a.rota.length)[0] ?? null;
}
