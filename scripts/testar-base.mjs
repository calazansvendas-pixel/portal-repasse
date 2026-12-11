// Testes do que o portal tem hoje: login/acesso e Painel do Administrador.
// Não usa Firebase nem grava nada.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const raiz = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(raiz, "package.json"));
const ts = require("typescript");
const cache = new Map();

/** Carrega um módulo TypeScript de src/, resolvendo os caminhos "@/" e relativos. */
function carregar(arquivo) {
  if (cache.has(arquivo)) return cache.get(arquivo).exports;
  const modulo = { exports: {} };
  cache.set(arquivo, modulo);
  const js = ts.transpileModule(fs.readFileSync(arquivo, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const importar = (nome) => {
    if (!nome.startsWith("@/") && !nome.startsWith(".")) return require(nome);
    const base = nome.startsWith("@/") ? path.join(raiz, "src", nome.slice(2)) : path.resolve(path.dirname(arquivo), nome);
    return carregar([`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((c) => fs.existsSync(c)));
  };
  new Function("module", "exports", "require", js)(modulo, modulo.exports, importar);
  return modulo.exports;
}
const lib = (nome) => carregar(path.join(raiz, "src/lib", `${nome}.ts`));

let total = 0;
let falhas = 0;
function conferir(nome, ok) {
  total++;
  if (!ok) {
    falhas++;
    console.log("FALHA:", nome);
  }
}

const { PERMISSOES, CARGOS, EMAIL_DONO, padraoDoCargo, calcularPermissoes, temPermissao, descendentesDe } = lib("auth/cargos");
conferir("permissões sem itens obsoletos", PERMISSOES.map((p) => p.id).join(",") === "gerenciarUsuarios,editarParametros,exportarRelatorios");
conferir("Dono tem todas", Object.values(padraoDoCargo("dono")).every(Boolean));
conferir("Administrador gerencia usuários", padraoDoCargo("administrador").gerenciarUsuarios);
conferir(
  "gerenciar usuários nasce só com administração e gerência",
  CARGOS.filter((c) => padraoDoCargo(c.id).gerenciarUsuarios).every((c) => c.role === "gerencia") &&
    CARGOS.filter((c) => c.role === "gerencia").every((c) => padraoDoCargo(c.id).gerenciarUsuarios)
);
conferir("trava do Dono vence ajuste individual", calcularPermissoes({ cargo: "dono", permissoesIndividuais: { editarParametros: false } }).editarParametros);
conferir("ajuste individual libera", temPermissao({ role: "assistente", permissoesIndividuais: { editarParametros: true } }, "editarParametros"));
conferir(
  "chave obsoleta gravada no perfil é inofensiva",
  temPermissao({ role: "assistente", permissoesEfetivas: { importarPlanilhas: true, editarParametros: false } }, "editarParametros") === false
);
const equipe = [{ uid: "b", superiorId: "a" }, { uid: "c", superiorId: "b" }, { uid: "d", superiorId: "x" }];
conferir("hierarquia por superiorId", [...descendentesDe("a", equipe)].sort().join(",") === "b,c");

const { contaLiberada } = lib("auth/cargos");
const semConfirmar = { email: "pessoa@exemplo.com", email_verified: false };
conferir("conta ativa passa sem e-mail verificado", contaLiberada({ role: "analista", ativo: true, status: "ativo" }, semConfirmar));
conferir("perfil antigo sem status segue passando", contaLiberada({ role: "analista", ativo: true }, semConfirmar));
conferir(
  "pendente, pausada e excluída não passam",
  ["pendente", "pausado", "excluido"].every((status) => !contaLiberada({ role: "gerencia", ativo: true, status }, semConfirmar))
);
conferir("ativo false não passa", !contaLiberada({ role: "gerencia", ativo: false, status: "ativo" }, semConfirmar));
conferir("Dono confirmado não depende do status", contaLiberada({ role: "gerencia", ativo: true, status: "pausado" }, { email: EMAIL_DONO, email_verified: true }));
conferir("e-mail do Dono sem confirmação não ganha exceção", !contaLiberada({ role: "gerencia", ativo: true, status: "pausado" }, { email: EMAIL_DONO, email_verified: false }));

const { MENUS, menusVisiveis, primeiraRota, menuDaRota, calcularMenus } = lib("auth/menus");
const dono = { cargo: "dono", role: "gerencia" };
conferir("menus: Painel do Administrador e 26 Etapas", MENUS.map((m) => m.rota).join(",") === "/painel-administrador,/painel-administrador/26-etapas");
conferir("Dono entra no Painel do Administrador", primeiraRota(dono) === "/painel-administrador");
conferir("sem permissão de usuários não há menu", primeiraRota({ role: "assistente", menusPermitidos: { painel_admin: true } }) === null);
conferir("permissão individual libera o painel", calcularMenus({ role: "assistente", permissoesIndividuais: { gerenciarUsuarios: true } }).painel_admin);
conferir(
  "menus antigos gravados no perfil não reaparecem",
  menusVisiveis({ ...dono, menusEfetivos: { painel: true, auditoria: true, organograma: true } }).length === 2
);
const bloqueadoNoBanco = { permissoesEfetivas: { gerenciarUsuarios: false }, menusEfetivos: { painel_admin: false }, menusPermitidos: { painel_admin: false } };
conferir("gerente entra mesmo com bloqueio gravado", primeiraRota({ cargo: "gerente_vendas_externo", role: "gerencia", ...bloqueadoNoBanco }) === "/painel-administrador");
conferir("gerência legada entra", primeiraRota({ role: "gerencia", ...bloqueadoNoBanco }) === "/painel-administrador");
conferir("e-mail do Dono entra com qualquer cargo", primeiraRota({ email: EMAIL_DONO, role: "assistente", ...bloqueadoNoBanco }) === "/painel-administrador");
const coordenador = { cargo: "coordenador_vendas", role: "coordenador" };
conferir("coordenador entra só nas 26 etapas", menusVisiveis(coordenador).map((m) => m.id).join(",") === "painel_etapas");
conferir("assistente não acessa as 26 etapas", primeiraRota({ cargo: "assistente_vendas", role: "assistente", menusPermitidos: { painel_etapas: true } }) === null);
conferir("rota das 26 etapas usa o menu próprio", menuDaRota("/painel-administrador/26-etapas").id === "painel_etapas");
conferir("gerente tem a permissão de usuários", temPermissao({ cargo: "gerente_vendas_externo", role: "gerencia", ...bloqueadoNoBanco }, "gerenciarUsuarios"));
conferir("rota removida não tem menu", menuDaRota("/organograma") === null && menuDaRota("/dashboard") === null);

const { chaveEmpreendimento } = lib("empreendimentos");
conferir("empreendimento escrito de dois jeitos é o mesmo", chaveEmpreendimento("  VISTA  dos Colibris ") === chaveEmpreendimento("Vista dos Colibris"));
const { lerParametros, PARAMETROS_PADRAO } = lib("parametros");
conferir("parâmetro inválido cai no padrão", lerParametros({ taxaAssinaturaMCMV: -1 }).taxaAssinaturaMCMV === PARAMETROS_PADRAO.taxaAssinaturaMCMV);
conferir("parâmetro válido é respeitado", lerParametros({ taxaAssinaturaMCMV: 700 }).taxaAssinaturaMCMV === 700);

// ---------------------------------------------------------------------------- 26 etapas
const { ETAPAS_26 } = lib("etapas/catalogo");
const { regraPadrao, montarPainel, idDaRegra, lerDadosRegra, resumirMudancas } = lib("etapas/regras");
const { rotearPasta, montarMensagem, aplicarLigacao } = lib("services/taskRouter");

conferir("26 etapas, sem código repetido", ETAPAS_26.length === 26 && new Set(ETAPAS_26.map((e) => e.codigo)).size === 26);
conferir("painel sem nada salvo tem 26 cards", montarPainel([]).length === 26);
conferir("toda etapa tem ação e mensagem sugeridas", ETAPAS_26.every((e) => regraPadrao(e.codigo).acao && Object.values(regraPadrao(e.codigo).mensagens).every(Boolean)));
conferir("3.07 tem os dois modos", Object.keys(regraPadrao("3.07").mensagens).join(",") === "lancamento,ajuste");
conferir("desistência: com crédito arquiva, sem crédito cancela", regraPadrao("2.05").seNaoContinuar === "0.15" && regraPadrao("0.07").seNaoContinuar === "3.99");
conferir("nenhuma sugestão fala em ligação", ETAPAS_26.every((e) => Object.values(regraPadrao(e.codigo).mensagens).every((m) => !/telefone|ligação|conversamos|nossa conversa/i.test(m))));

const regra = (praca, produto, nome) => ({ ...regraPadrao("2.05"), id: idDaRegra("2.05", praca, produto), praca, produto, colaboradorNome: nome });
const regras = [regra("", "", "Geral"), regra("Serra", "", "Praça"), regra("", "Morada Vitória", "Produto")];
const quem = (pasta, catalogo) => {
  const r = rotearPasta(regras, { etapa: "2.05 - Crédito Aprovado", ...pasta }, catalogo);
  return `${r.prioridade}:${r.regra.colaboradorNome}`;
};
conferir("prioridade 1: produto vence a praça", quem({ produto: "MORADA DE VITÓRIA", praca: "Serra" }) === "1:Produto");
conferir("prioridade 2: praça", quem({ produto: "Outro", praca: "Serra" }) === "2:Praça");
conferir("praça vem do catálogo de empreendimentos", quem({ produto: "Colibris" }, [{ nome: "Colibris", praca: "Serra" }]) === "2:Praça");
conferir("prioridade 3: regra geral", quem({ produto: "Outro", praca: "Vila Velha" }) === "3:Geral");
conferir("sem nada salvo, vale a sugestão", rotearPasta([], { etapa: "0.99" }).regra.cargo === "analista");
conferir("etapa fora das 26 não é roteada", rotearPasta(regras, { etapa: "7.77" }) === null);
conferir("card salvo substitui a sugestão sem duplicar", montarPainel(regras).length === 28);

const pasta = { etapa: "2.05", cliente: "{unidade}", produto: "Colibris", unidade: "301", financiamento: "MCMV" };
const semLigacao = montarMensagem(regraPadrao("2.05"), pasta);
const comLigacao = montarMensagem(regraPadrao("2.05"), pasta, { falouPorTelefone: true });
conferir("sem ligação não cita telefone", !/telefone|ligação/i.test(semLigacao));
conferir("com ligação entra a frase depois da saudação", comLigacao.startsWith("Olá! Conforme conversamos por telefone, o crédito"));
conferir(
  "frase escrita pelo gestor sai quando não houve ligação",
  aplicarLigacao("Olá! Conforme falamos na ligação, o contrato saiu.", false) === "Olá! O contrato saiu."
);
conferir("ligação não duplica a frase", aplicarLigacao("Olá! Conforme conversamos por telefone, segue.", true).match(/Conforme/g).length === 1);
conferir("placeholders preenchidos sem reprocessar o valor", semLigacao.includes("o cliente {unidade} (Colibris, unidade 301)") && semLigacao.includes("(MCMV)"));
conferir("sem observação o bloco some", !montarMensagem(regraPadrao("0.07"), { etapa: "0.07" }).includes("Observação"));
conferir("observação entra literal", montarMensagem(regraPadrao("0.07"), { etapa: "0.07", observacao: "Falta $& o RG" }).endsWith("Observação:\nFalta $& o RG"));
conferir("5.03 usa as taxas dos parâmetros", montarMensagem(regraPadrao("5.03"), { etapa: "5.03" }, { parametros: { ...PARAMETROS_PADRAO, taxaAssinaturaMCMV: 700 } }).includes("MCMV R$ 700 | SBPE R$ 2.000"));

conferir("API recusa etapa inventada", typeof lerDadosRegra({ codigo: "9.99", cargo: "analista" }) === "string");
conferir("log diz o que mudou", resumirMudancas(regraPadrao("2.05"), { ...regraPadrao("2.05"), cargo: "analista" }) === "Cargo: Assistente → Analista");

// ---------------------------------------------------------------------------- proteção de Administrador
const { planejarAcao } = lib("auth/acoesUsuario");
const conta = (uid, cargo) => ({ uid, cargo, role: "gerencia", status: "ativo", ativo: true, nome: uid, email: `${uid}@exemplo.com`, superiorId: "chefe" });
const contas = [conta("chefe", "dono"), conta("admA", "administrador"), conta("admB", "administrador")];
const editar = (ator, cargo) => planejarAcao(ator, contas[2], contas, { tipo: "editar", dados: {}, cargo, superiorId: "chefe" }, {}, "2026-01-01");
conferir("Administrador não rebaixa outro Administrador", editar(contas[1], "diretor_vendas").ok === false);
conferir("Dono rebaixa Administrador", editar(contas[0], "diretor_vendas").ok === true);
conferir("Administrador ainda edita outro sem trocar o cargo", editar(contas[1], "administrador").ok === true);

// ---------------------------------------------------------------------------- erro interno não vaza
const { respostaDeErro } = lib("server/usuarios");
const registrar = console.error;
let noLog = "";
console.error = (...a) => (noLog = a.map(String).join(" "));
const resposta = respostaDeErro("teste", new Error("detalhe-secreto"));
console.error = registrar;
conferir("erro 500 devolve mensagem genérica", resposta.status === 500 && !JSON.stringify(await resposta.json()).includes("detalhe-secreto"));
conferir("detalhe técnico fica no log do servidor", noLog.includes("detalhe-secreto"));

// ---------------------------------------------------------------------------- edição simultânea
const { salvarRegra } = lib("server/etapas");
/** Firestore de mentira, em memória: só o que salvarRegra usa. */
function bancoFalso() {
  const docs = new Map();
  const ref = (id) => ({ id, collection: () => ({ doc: () => ({ id: `${id}/historico` }) }) });
  return {
    docs,
    collection: () => ({ doc: ref }),
    runTransaction: (fn) =>
      fn({
        get: async (r) => ({ exists: docs.has(r.id), data: () => docs.get(r.id) }),
        set: (r, dados, op) => docs.set(r.id, op?.merge ? { ...docs.get(r.id), ...dados } : dados),
        create: () => {},
      }),
  };
}
const banco = bancoFalso();
const autor = { uid: "u", nome: "Gestor" };
const dadosDe = (extra) => ({ ...regraPadrao("2.05"), acao: "texto", ...extra });
const salvar = (versao, extra = {}, idOriginal = "2.05") => salvarRegra(banco, dadosDe(extra), idOriginal, versao, autor);
const primeira = await salvar(null);
conferir("card nunca salvo grava com versão nula", !primeira.erro && banco.docs.has("2.05"));
const atrasado = await salvar(null, { acao: "de outro gestor" });
conferir("quem abriu antes da gravação recebe conflito 409", atrasado.status === 409 && atrasado.conflito === true);
conferir("conflito não grava nada", banco.docs.get("2.05").acao === "texto");
await new Promise((r) => setTimeout(r, 5));
const segunda = await salvar(primeira.ultimaAlteracao.em, { acao: "novo" });
conferir("versão atual grava", !segunda.erro && banco.docs.get("2.05").acao === "novo");
conferir("versão antiga volta a dar conflito", (await salvar(primeira.ultimaAlteracao.em)).conflito === true);
const excecao = await salvar(primeira.ultimaAlteracao.em, { praca: "Serra" });
conferir("criar exceção não depende da versão da regra geral", !excecao.erro);
banco.docs.set(excecao.id, { ...banco.docs.get(excecao.id), removida: true });
conferir(
  "exceção removida por outra pessoa não renasce",
  (await salvar(excecao.ultimaAlteracao.em, { praca: "Serra" }, excecao.id)).conflito === true
);

// ---------------------------------------------------------------------------- praça do assistente
const { PRACAS_OFICIAIS } = lib("pracas");
const novato = { uid: "n", status: "pendente", ativo: false, nome: "n", email: "n@exemplo.com" };
const aprovar = (praca) => planejarAcao(contas[0], novato, [...contas, novato], { tipo: "aprovar", cargo: "assistente_vendas", praca }, {}, "2026-01-01");
conferir("assistente aceita todas as praças oficiais, inclusive Vitória", PRACAS_OFICIAIS.includes("Vitória") && PRACAS_OFICIAIS.every((p) => aprovar(p).ok));
conferir("nome de pessoa não é mais praça", ["layza", "eliane", "catharina", ""].every((p) => !aprovar(p).ok));
const destinos = [...fs.readFileSync(path.join(raiz, "scripts/migrar-pracas-assistentes.mjs"), "utf8").matchAll(/^  (layza|eliane|catharina): "([^"]+)",$/gm)];
conferir("migração só aponta para praças oficiais", destinos.length === 3 && destinos.every((d) => PRACAS_OFICIAIS.includes(d[2])));

console.log(falhas ? `${falhas} FALHA(S) de ${total}` : `TUDO OK (${total} verificações)`);
process.exit(falhas ? 1 : 0);
