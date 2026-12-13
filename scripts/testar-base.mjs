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
conferir("menus na ordem pedida", MENUS.map((m) => m.rota).join(",") === "/fila-kanban,/importar-planilha,/painel-administrador,/painel-administrador/26-etapas");
const veImportar = (role) => menusVisiveis({ role, menusPermitidos: { importar_planilha: true } }).some((m) => m.id === "importar_planilha");
conferir("gerência, coordenação e análise importam", ["gerencia", "coordenador", "analista"].every(veImportar));
conferir("assistente e corretor não importam, nem com a chave ligada", !veImportar("assistente") && !veImportar("corretor"));
conferir("rota de importação é protegida pelo menu próprio", menuDaRota("/importar-planilha").id === "importar_planilha");
conferir("Dono entra no Painel do Administrador", menusVisiveis(dono).some((m) => m.id === "painel_admin"));
conferir("depois do login, a primeira tela é a Fila Kanban", primeiraRota(dono) === "/fila-kanban");
conferir("sem permissão de usuários não há Painel Admin", primeiraRota({ role: "assistente", menusPermitidos: { painel_admin: true } }) === "/fila-kanban");
conferir("corretor não tem menu, nem o Kanban", primeiraRota({ role: "corretor", menusPermitidos: { fila_kanban: true } }) === null);
conferir("permissão individual libera o painel", calcularMenus({ role: "assistente", permissoesIndividuais: { gerenciarUsuarios: true } }).painel_admin);
conferir(
  "menus antigos gravados no perfil não reaparecem",
  menusVisiveis({ ...dono, menusEfetivos: { painel: true, auditoria: true, organograma: true } }).length === 4
);
const bloqueadoNoBanco = { permissoesEfetivas: { gerenciarUsuarios: false }, menusEfetivos: { painel_admin: false }, menusPermitidos: { painel_admin: false } };
conferir("gerente entra mesmo com bloqueio gravado", menusVisiveis({ cargo: "gerente_vendas_externo", role: "gerencia", ...bloqueadoNoBanco }).some((m) => m.id === "painel_admin"));
conferir("gerência legada entra", menusVisiveis({ role: "gerencia", ...bloqueadoNoBanco }).some((m) => m.id === "painel_admin"));
conferir("e-mail do Dono entra com qualquer cargo", menusVisiveis({ email: EMAIL_DONO, role: "assistente", ...bloqueadoNoBanco }).some((m) => m.id === "painel_admin"));
const coordenador = { cargo: "coordenador_vendas", role: "coordenador" };
conferir("coordenador vê Kanban, importação e 26 etapas", menusVisiveis(coordenador).map((m) => m.id).join(",") === "fila_kanban,importar_planilha,painel_etapas");
conferir(
  "assistente só tem o Kanban",
  menusVisiveis({ cargo: "assistente_vendas", role: "assistente", menusPermitidos: { painel_etapas: true } }).map((m) => m.id).join(",") === "fila_kanban"
);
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

// ---------------------------------------------------------------------------- matriz oficial das 26 etapas
// codigo | cargo | SLA (0 = sem prazo) | destinos | se não continuar
const MATRIZ = `
0.01|assistente|5|0.99|3.99
0.04|assistente|5|0.99|3.99
0.07|assistente|5|0.99|3.99
0.15|assistente|0||
0.80|assistente|1|0.99,0.07,3.07,3.99|3.99
0.99|analista|2|2.05,3.10,3.11|3.99
1.17|assistente|5|0.99|3.99
2.05|assistente|5|3.07|0.15
2.051|assistente|5|3.07|0.15
2.07|analista|3|Reavaliação|3.99
2.08|analista|3|Reavaliação|3.99
2.09|assistente|5|Reanálise|3.99
3.07|assistente|5|3.90|0.15
3.10|assistente|5|3.07|0.15
3.11|assistente|5|3.07|0.15
3.90|analista|2|5.03|0.15
3.99|assistente|0||
4.03|assistente|5|3.07|0.15
5.03|assistente|2|5.05,5.07|0.15
5.04|assistente|5|5.03|0.15
5.05|assistente|2|5.06|0.15
5.06|assistente|3|5.07,5.17|0.15
5.07|assistente|3|5.17|0.15
5.17|analista|2|9.01|0.15
9.01|assistente|5|9.09|0.15
9.09|assistente|0||`.trim().split("\n");
const emLinha = (x) => [x.codigo, x.cargo, x.slaDias ?? 0, x.destinos.join(","), x.seNaoContinuar].join("|");
const divergentes = MATRIZ.filter((linha, i) => emLinha(ETAPAS_26[i]) !== linha);
conferir(`as 26 etapas seguem a matriz oficial ${divergentes.join(" ; ")}`, MATRIZ.length === 26 && !divergentes.length);
conferir("destino especial é aceito pela API", typeof lerDadosRegra(regraPadrao("2.07")) === "object");
conferir("0.99 não promete aprovação nem pasta completa", !/aprovad|completa/i.test(regraPadrao("0.99").mensagens.padrao));
conferir('3.07 lançamento nunca diz "correto"', !/corret[oa]\b/i.test(regraPadrao("3.07").mensagens.lancamento));
conferir("5.03 traz a ordem de assinatura", /1º Corretor[\s\S]*2º Fiador[\s\S]*3º 1º Proponente[\s\S]*4º 2º Proponente/.test(regraPadrao("5.03").mensagens.padrao));
conferir("5.05 pede o e-mail completo com a carta", /e-mail completo/.test(regraPadrao("5.05").mensagens.padrao) && /boas-vindas/.test(regraPadrao("5.05").mensagens.padrao));

// ---------------------------------------------------------------------------- distribuição da equipe
const { pracaDaPasta, responsavelPadrao } = lib("services/taskRouter");
const quemCuida = (produto, praca = "", cargo = "assistente") => responsavelPadrao(cargo, pracaDaPasta(produto, praca));
conferir("Morada Vitória, Vitória e Jardim Camburi → Catharina", [quemCuida("Morada Vitória"), quemCuida("Outro", "Vitória"), quemCuida("Outro", "Loja Jardim Camburi")].every((n) => n === "Catharina"));
conferir("Vila Velha → Andressa", ["Vista do Arvoredo", "VISTA DOS ARAÇÁS", "Passeio das Águas"].every((p) => quemCuida(p) === "Andressa") && quemCuida("Outro", "Vila Velha") === "Andressa");
conferir("Serra → Eliane", ["Vista dos Colibris", "Vista Tropical", "Residencial Colina das Amoras"].every((p) => quemCuida(p) === "Eliane") && quemCuida("Outro", "Serra") === "Eliane");
conferir("etapa de analista → Paulo", quemCuida("Vista dos Colibris", "", "analista") === "Paulo");
conferir("praça desconhecida fica sem responsável", quemCuida("Outro", "Linhares") === "");

// ---------------------------------------------------------------------------- planilha
const { lerMatriz, codigoDaCelula, lerValor, lerData } = lib("kanban/planilha");
conferir("etapa em vários formatos", codigoDaCelula(0.8) === "0.80" && codigoDaCelula(3.1) === "3.10" && codigoDaCelula("2.051 - Ajustes") === "2.051" && codigoDaCelula("5,03") === "5.03" && codigoDaCelula("Crédito Aprovado") === "2.05" && codigoDaCelula("7.77") === "");
conferir("valores em reais", lerValor("R$ 6.500,00") === 6500 && lerValor("6.500") === 6500 && lerValor(6500.5) === 6500.5 && lerValor("") === null);
conferir("datas", lerData("05/12/2026") === "2026-12-05" && lerData("2026-12-05") === "2026-12-05" && lerData("ontem") === null);
const CABECALHO = ["Etapa", "Cliente / Proponente", "Empreendimento", "Unidade", "Corretor", "Imobiliária", "Praça/Loja", "Observação", "Financiamento", "Renda", "Dt. Inclusão"];
const LINHA = ["2.05 - Crédito Aprovado", "João da Silva", "Vista dos Colibris", "301", "Marcos", "Imob X", "Serra", "Falta o IR", "MCMV", "R$ 6.000,00", "01/11/2026"];
const lida = lerMatriz([["Relatório"], CABECALHO, LINHA, ["xx", "Sem Etapa"], ["", ""]]);
conferir("cabeçalho é achado mesmo abaixo do título", lida?.linhas.length === 1 && lida.ignoradas.length === 1);
conferir(
  "colunas vão para os campos certos",
  lida.linhas[0].etapa === "2.05" && lida.linhas[0].cliente === "João da Silva" && lida.linhas[0].corretor === "Marcos · Imob X" && lida.linhas[0].renda === 6000 && lida.linhas[0].dataInclusao === "2026-11-01"
);
conferir("lista as colunas reconhecidas com o título original", lida.reconhecidas.some((c) => c.campo === "Etapa do processo" && c.titulo === "Etapa") && lida.reconhecidas.length === CABECALHO.length && lida.ausentes.join(",") === "Número,Dt. inclusão etapa");
conferir("avisa a coluna que faltou", lerMatriz([["Etapa", "Cliente"], ["0.99", "Ana"]]).ausentes.includes("Renda"));
conferir("planilha sem Etapa e Cliente é recusada", lerMatriz([["A", "B"], ["1", "2"]]) === null);

// Layout do relatório exportado pelo portal (dados fictícios).
const PORTAL = ["Número", "Fase", "Grupo de etapa", "Etapa vistoria atual", "Etapa do processo", "1º Proponente", "2º Proponente", "Empreendimento", "Cidade do empreendimento", "Bloco", "Unidade", "Responsáveis pela pasta", "Data Inclusão", "Dt. inclusão etapa", "Financiamento negociado", "Renda Familiar", "Motivo", "Observação"];
const doPortal = ["\u00a012345\u00a0 ", "FASE ÚNICA", "3 - Fluxo", "0.01", "3.07 - Fluxo ajustado - para análise interna", "Ana Teste", "Beto Teste", "MORADA VITÓRIA", "Serra", "02", "101", "Imob X", "01/10/2026", "05/11/2026", "MCMV", "R$ 5.500,00", "Pendência de fluxo", "Ajustar parcela"];
const portal = lerMatriz([PORTAL, doPortal]);
const p1 = portal?.linhas[0];
conferir('"Fase = FASE ÚNICA" não vira etapa: lê 3.07 de "Etapa do processo"', p1?.etapa === "3.07" && !portal.ignoradas.length);
conferir("sem coluna de etapa, Fase e Grupo de etapa não servem", lerMatriz([["Fase", "Grupo de etapa", "Etapa vistoria atual", "1º Proponente"], ["3.07", "3.07", "3.07", "Ana"]]) === null);
conferir("colunas do portal nos campos certos", p1.numero === "12345" && p1.cliente === "Ana Teste" && p1.unidade === "Bloco 02 - 101" && p1.praca === "Serra" && p1.corretor === "Imob X" && p1.financiamento === "MCMV" && p1.renda === 5500 && p1.motivo === "Pendência de fluxo" && p1.observacao === "Ajustar parcela");
conferir("duas datas separadas: inclusão e etapa", p1.dataInclusao === "2026-10-01" && p1.dataEtapa === "2026-11-05");
conferir("data do Excel com hora não pula para o dia seguinte", lerData(new Date(2026, 10, 5, 18, 30)) === "2026-11-05" && lerData(new Date(2026, 10, 4, 23, 59, 40)) === "2026-11-05");
conferir("Morada Vitória é Vitória / Catharina, mesmo com outra cidade", pracaDaPasta(p1.empreendimento, p1.praca) === "Vitória" && quemCuida(p1.empreendimento, p1.praca) === "Catharina");

const { lerArquivo } = lib("kanban/lerArquivo");
const XLSX = require("xlsx");
const livro = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([CABECALHO, [0.8, ...LINHA.slice(1, 10), new Date(2026, 10, 1)]], { cellDates: true }), "Base");
const bytesXlsx = XLSX.write(livro, { type: "buffer", bookType: "xlsx" });
const doExcel = await lerArquivo({ name: "base.xlsx", arrayBuffer: async () => bytesXlsx });
conferir("lê .xlsx (etapa numérica e data do Excel)", doExcel.linhas[0]?.etapa === "0.80" && doExcel.linhas[0].dataInclusao === "2026-11-01");
const csv = Buffer.from([CABECALHO, ["0.80", ...LINHA.slice(1)]].map((l) => l.join(";")).join("\r\n"), "latin1");
const doCsv = await lerArquivo({ name: "base.csv", arrayBuffer: async () => csv });
conferir("lê .csv com ponto e vírgula e acento do Excel", doCsv.linhas[0]?.etapa === "0.80" && doCsv.linhas[0].cliente === "João da Silva" && doCsv.linhas[0].dataInclusao === "2026-11-01");

// ---------------------------------------------------------------------------- importação sem perder histórico
const { importarPastas, conferirImportacao, idDaPasta } = lib("server/pastas");
function bancoDaFila() {
  const docs = new Map();
  let n = 0;
  const aplicar = (caminho, d) => {
    const novo = { ...docs.get(caminho) };
    for (const [k, v] of Object.entries(d)) {
      if (v?.constructor?.name === "DeleteTransform") delete novo[k];
      else novo[k] = v?.elements ? [...(novo[k] ?? []), ...v.elements] : v;
    }
    docs.set(caminho, novo);
  };
  const ref = (caminho) => ({
    set: async (d) => void docs.set(caminho, d),
    update: async (d) => aplicar(caminho, d),
    delete: async () => void docs.delete(caminho),
    path: caminho,
    id: caminho.split("/").pop(),
    collection: (sub) => ({ doc: (id) => ref(`${caminho}/${sub}/${id ?? ++n}`) }),
    get: async () => ({ exists: docs.has(caminho), data: () => docs.get(caminho) }),
  });
  return {
    docs,
    collection: (nome) => ({
      doc: (id) => ref(`${nome}/${id}`),
      get: async () => ({
        docs:
          nome === "users"
            ? [{ id: "uid-paulo", data: () => ({ nome: "Paulo Fianco", ativo: true }) }]
            : [...docs].filter(([c]) => c.split("/").length === 2 && c.startsWith(`${nome}/`)).map(([c, d]) => ({ id: c.split("/")[1], data: () => d })),
      }),
    }),
    getAll: async (...refs) => Promise.all(refs.map((r) => r.get())),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), update: (r, d) => r.update(d), delete: (r) => r.delete() }),
    batch: () => {
      const acoes = [];
      return {
        create: (r, d) => acoes.push(() => {
          if (docs.has(r.path)) throw new Error("já existe");
          docs.set(r.path, d);
        }),
        update: (r, d) => acoes.push(() => aplicar(r.path, d)),
        commit: async () => acoes.forEach((a) => a()),
      };
    },
  };
}
const fila = bancoDaFila();
const manual = { codigo: "0.07", acao: "regra do gestor" };
fila.docs.set("configuracoes_etapas/0.07", manual);
const base = lida.linhas[0];
const r1 = await importarPastas(fila, [base, { ...base, cliente: "Maria", etapa: "0.07" }, { ...base, cliente: "Ana", etapa: "0.99" }], "dia1.xlsx", autor, "2026-12-01T12:00:00.000Z");
conferir("1ª importação cria as pastas", r1.novas === 3 && r1.atualizadas === 0);
conferir("grava a política só das etapas sem regra", r1.regrasSugeridas.join(",") === "0.99,2.05" && fila.docs.get("configuracoes_etapas/2.05").origem === "sugerida_ia");
conferir("regra salva pelo gestor fica intacta", fila.docs.get("configuracoes_etapas/0.07") === manual);
conferir("etapa de analista nasce com o Paulo", fila.docs.get("configuracoes_etapas/0.99").colaboradorNome === "Paulo Fianco");
const antesDaPrevia = JSON.stringify([...fila.docs]);
const previa = await conferirImportacao(fila, [{ ...base, etapa: "3.07" }, { ...base, cliente: "Maria", etapa: "0.07" }, { ...base, cliente: "Novo" }, { ...base, cliente: "Novo" }]);
conferir("conferência separa mudou, mesma etapa e nova (sem repetir)", previa.map((i) => i.situacao).join(",") === "mudou,mesma,nova" && previa[0].etapaAnterior === "2.05");
conferir("conferência não grava nada", JSON.stringify([...fila.docs]) === antesDaPrevia);
const r2 = await importarPastas(fila, [{ ...base, cliente: "JOAO DA SILVA", etapa: "3.07", observacao: "Fluxo lançado", corretor: "" }], "dia2.xlsx", autor, "2026-12-05T12:00:00.000Z");
const joao = fila.docs.get(`pastas_operacionais/${idDaPasta(base)}`);
conferir("mesma pasta (sem acento/caixa) é atualizada, não duplicada", r2.novas === 0 && r2.atualizadas === 1 && r2.mudaramDeEtapa === 1);
conferir("histórico acumula em vez de sobrescrever", joao.historicoImportacoes.map((h) => h.nomeArquivo).join(",") === "dia1.xlsx,dia2.xlsx" && joao.historicoImportacoes[0].observacao === "Falta o IR");
conferir("card muda de etapa e célula vazia não apaga o corretor", joao.etapa === "3.07" && joao.etapaDesde === "2026-12-05T12:00:00.000Z" && joao.corretor === "Marcos · Imob X");

// ---------------------------------------------------------------------------- card: alertas, resumo, mensagem
const filaPortal = bancoDaFila();
await importarPastas(filaPortal, [p1], "portal.xlsx", autor, "2026-12-01T12:00:00.000Z");
const r3 = await importarPastas(filaPortal, [{ ...p1, cliente: "Ana Teste da Silva", unidade: "Bloco 02 - 102" }], "portal2.xlsx", autor, "2026-12-02T12:00:00.000Z");
const ana = filaPortal.docs.get(`pastas_operacionais/${idDaPasta(p1)}`);
conferir("o Número identifica a pasta, mesmo mudando nome e unidade", r3.novas === 0 && r3.atualizadas === 1 && ana.historicoImportacoes.length === 2);
conferir("SLA conta da data da etapa na planilha", ana.etapaDesde === "2026-11-05T15:00:00.000Z");
conferir("motivo entra no histórico", ana.historicoImportacoes[0].observacao === "Motivo: Pendência de fluxo · Ajustar parcela");

const { alertasDaPasta, resumoDaLinhaDoTempo, mensagemDaPasta, distribuir } = lib("kanban/pastas");
const card = (extra) => ({ ...base, id: "x", etapaDesde: "2026-12-01T12:00:00.000Z", criadoEm: "2026-12-01T12:00:00.000Z", atualizadoEm: "2026-12-01T12:00:00.000Z", historicoImportacoes: joao.historicoImportacoes, ...extra });
const ids = (p) => alertasDaPasta(p, PARAMETROS_PADRAO, new Date("2026-12-11T12:00:00Z")).map((a) => a.id).join(",");
conferir("alertas da 2.05: SLA, 25 dias e Faixa 3→4", ids(card()) === "sla,dias25,faixa4");
conferir("avaliação acima do teto desliga o Faixa 4", !ids(card({ avaliacao: 450000 })).includes("faixa4"));
conferir("0.80 mostra a meta", ids(card({ etapa: "0.80" })).startsWith("meta080"));
conferir("etapa sem prazo nunca vence", ids(card({ etapa: "9.09" })) === "");
const resumoTempo = resumoDaLinhaDoTempo(joao.historicoImportacoes);
conferir("resumo conta as etapas em ordem", resumoTempo.length === 2 && resumoTempo[0].includes("2.05") && resumoTempo[1].includes("3.07"));
const { documentosDaObservacao, documentosDaPasta, DOCUMENTOS_BASICOS } = lib("kanban/documentos");
const extras = documentosDaObservacao([
  "Falta DARF de pagamento, comprovante de endereço do fiador e averbação de divórcio.",
  "Enviar comprovante de baixa CONRES para reanálise; declaração de IR pendente",
  "Falta comprovante de renda e comprovante de residência",
]);
conferir("extrai os documentos da observação", extras.join("|") === "DARF de pagamento|Comprovante de endereço do fiador|Averbação de divórcio|Comprovante de baixa CONRES|Declaração de IR");
const sujo = documentosDaObservacao(["1 - Apresentar o IR; 2 - DECLARAÇÃO DE IMPOSTO DE RENDAData da Comprovação", "Extratos bancários de FULANO DE TAL.Quitar a dívida3- Termo de rescisão", "&#9473;&#9473; DECLARA IR: SIM", "Pendente comp de residencia do fiador"]);
conferir("limpa frase colada, nome de pessoa e resíduo do portal", sujo.join("|") === "Declaração de IR|Declaração de imposto de renda|Extratos bancários|Termo de rescisão|Comprovante de residencia do fiador");
conferir("observação sem documento não cria item", documentosDaObservacao(["Cliente aguardando retorno do corretor", "Falta o comprovante"]).length === 0);
const docs = documentosDaPasta(card({ etapa: "0.07", observacao: "Ok", historicoImportacoes: [{ dataHora: "2026-12-01T12:00:00.000Z", nomeArquivo: "a", etapa: "0.07", observacao: "Falta DARF de pagamento" }] }));
conferir("documento pedido numa planilha antiga continua no checklist", docs.length === DOCUMENTOS_BASICOS.length + 1 && docs.at(-1).daObservacao === true);
conferir("lista básica só nas etapas documentais", documentosDaPasta(card({ etapa: "5.03", observacao: "", historicoImportacoes: [] })).length === 0);
conferir("checklist sem frases instrucionais", ETAPAS_26.every((e) => e.passos.every((p) => !/^se |ligar|gatilho|alerta/i.test(p))));
conferir("mensagem do card não cita empreendimento nem unidade", !/Vista dos Colibris|unidade 301/.test(mensagemDaPasta(regraPadrao("2.05"), card())));

filaPortal.docs.get(`pastas_operacionais/${idDaPasta(p1)}`).checklist = { documentos: ["renda"] };
await importarPastas(filaPortal, [{ ...p1, etapa: "0.07" }], "portal3.xlsx", autor, "2026-12-03T12:00:00.000Z");
conferir("reimportar preserva o que já foi baixado", filaPortal.docs.get(`pastas_operacionais/${idDaPasta(p1)}`).checklist.documentos[0] === "renda");

const fala = mensagemDaPasta(regraPadrao("3.99"), card({ etapa: "3.99", observacao: "Solicitada por outra equipe" }), { falouPorTelefone: true });
conferir("3.99 de outra equipe explica a regra dos 30 dias", /30 dias/.test(fala) && /conversamos por telefone/.test(fala));
conferir("card distribui pela política", distribuir(card(), [], []).responsavel === "Eliane");

const { gerarComIA } = lib("server/ia");
delete process.env.GEMINI_API_KEY;
conferir("sem chave de IA, vale a mensagem das regras", (await gerarComIA(card(), regraPadrao("2.05"), false, { mensagem: "oi", resumo: [] })).origem === "regras");

// ---------------------------------------------------------------------------- lotes: excluir uma planilha
const { listarLotes, excluirLote, listarPastas } = lib("server/pastas");
const base_lotes = bancoDaFila();
const pastaDe = (l) => base_lotes.docs.get(`pastas_operacionais/${idDaPasta(l)}`);
const antiga = { ...base, cliente: "Pasta Antiga", etapa: "0.04", observacao: "Original", corretor: "Corretor A" };
// Pasta importada antes de existirem lotes: entrada sem importId nem linha.
base_lotes.docs.set(`pastas_operacionais/${idDaPasta(antiga)}`, {
  ...antiga, etapaDesde: "2026-11-01T15:00:00.000Z", criadoEm: "2026-11-01T12:00:00.000Z", atualizadoEm: "2026-11-01T12:00:00.000Z",
  historicoImportacoes: [{ dataHora: "2026-11-01T12:00:00.000Z", nomeArquivo: "velha.xlsx", etapa: "0.04", observacao: "Original" }],
});
const nova = { ...base, cliente: "Pasta Nova", etapa: "0.01", observacao: "Chegou", dataEtapa: null };
const l1 = await importarPastas(base_lotes, [{ ...antiga, etapa: "0.07", observacao: "Do lote 1", corretor: "Corretor B", dataEtapa: null }, nova], "lote1.xlsx", autor, "2026-12-01T12:00:00.000Z");
const l2 = await importarPastas(base_lotes, [{ ...nova, etapa: "0.04", observacao: "Do lote 2", corretor: "", dataEtapa: null }], "lote2.xlsx", autor, "2026-12-02T12:00:00.000Z");
const lotes = await listarLotes(base_lotes);
conferir("lotes em ordem, com contagens", lotes.map((l) => l.nomeArquivo).join() === "lote2.xlsx,lote1.xlsx" && lotes[1].pastasCriadas === 1 && lotes[1].pastasAtualizadas === 1 && lotes[1].totalLinhas === 2);
conferir("card e histórico guardam o lote", pastaDe(nova).importIdOrigem === l1.importId && pastaDe(nova).historicoImportacoes.map((h) => h.importId).join() === `${l1.importId},${l2.importId}`);
conferir("a tela não recebe as cópias de restauração", (await listarPastas(base_lotes)).every((p) => !p.estadoBase && p.historicoImportacoes.every((h) => !h.linha)));
pastaDe(antiga).checklist = { documentos: ["renda"] };

const e1 = await excluirLote(base_lotes, l1.importId);
conferir("excluir lote não remove card que veio de outra planilha", e1.removidas === 0 && e1.restauradas === 2);
conferir("pasta antiga volta ao que era, com o checklist", pastaDe(antiga).etapa === "0.04" && pastaDe(antiga).observacao === "Original" && pastaDe(antiga).corretor === "Corretor A" && pastaDe(antiga).etapaDesde === "2026-11-01T15:00:00.000Z" && pastaDe(antiga).historicoImportacoes.length === 1 && pastaDe(antiga).checklist.documentos[0] === "renda");
conferir("card criado no lote excluído passa a ser do seguinte", pastaDe(nova).importIdOrigem === l2.importId && pastaDe(nova).observacao === "Do lote 2" && pastaDe(nova).criadoEm === "2026-12-02T12:00:00.000Z");
const e2 = await excluirLote(base_lotes, l2.importId);
conferir("card que só existia pelo lote é removido", e2.removidas === 1 && e2.restauradas === 0 && !pastaDe(nova) && !!pastaDe(antiga));
conferir("lote sai da lista e não exclui duas vezes", (await listarLotes(base_lotes)).length === 0 && (await excluirLote(base_lotes, l2.importId)) === null);

const l3 = await importarPastas(base_lotes, [{ ...antiga, etapa: "0.07", observacao: "Três", dataEtapa: null }], "lote3.xlsx", autor, "2026-12-03T12:00:00.000Z");
await importarPastas(base_lotes, [{ ...antiga, etapa: "1.17", observacao: "Quatro", dataEtapa: null }], "lote4.xlsx", autor, "2026-12-04T12:00:00.000Z");
const l4 = (await listarLotes(base_lotes))[0];
await excluirLote(base_lotes, l4.importId);
conferir("excluir o mais recente volta ao lote anterior", pastaDe(antiga).etapa === "0.07" && pastaDe(antiga).observacao === "Três" && pastaDe(antiga).etapaDesde === "2026-12-03T12:00:00.000Z" && pastaDe(antiga).historicoImportacoes.at(-1).importId === l3.importId);

const inicial = bancoDaFila();
const chaveAntiga = `pastas_operacionais/${idDaPasta(antiga)}`;
inicial.docs.set(chaveAntiga, {
  ...antiga, etapaDesde: "2026-11-01T15:00:00.000Z", criadoEm: "2026-11-01T12:00:00.000Z", atualizadoEm: "2026-11-01T12:00:00.000Z", importIdOrigem: "inicial",
  historicoImportacoes: [{ dataHora: "2026-11-01T12:00:00.000Z", nomeArquivo: "velha.xlsx", etapa: "0.04", observacao: "Original", importId: "inicial" }],
});
inicial.docs.set("lotes_importacao/inicial", { importId: "inicial", dataHoraImportacao: "2026-11-01T12:00:00.000Z" });
const depois = await importarPastas(inicial, [{ ...antiga, etapa: "0.07", corretor: "", dataEtapa: null }], "nova.xlsx", autor, "2026-12-01T12:00:00.000Z");
await excluirLote(inicial, "inicial");
const resto = inicial.docs.get(chaveAntiga);
conferir("excluir o lote inicial não carrega dados dele para o card", resto.etapa === "0.07" && resto.corretor === "" && resto.importIdOrigem === depois.importId);

console.log(falhas ? `${falhas} FALHA(S) de ${total}` : `TUDO OK (${total} verificações)`);
process.exit(falhas ? 1 : 0);
