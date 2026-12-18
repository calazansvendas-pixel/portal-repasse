// Testes do que o portal tem hoje: login/acesso e Painel do Administrador.
// Não usa Firebase nem grava nada.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const raiz = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(raiz, "package.json"));
const ts = require("typescript");
const cache = new Map();
// O e-mail do Dono vem do ambiente: nos testes, um fictício.
process.env.NEXT_PUBLIC_OWNER_EMAIL = "dono@exemplo.test";

/** Carrega um módulo TypeScript de src/, resolvendo os caminhos "@/" e relativos. */
function carregar(arquivo) {
  if (cache.has(arquivo)) return cache.get(arquivo).exports;
  const modulo = { exports: {} };
  cache.set(arquivo, modulo);
  const js = ts.transpileModule(fs.readFileSync(arquivo, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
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
conferir("menus na ordem pedida", MENUS.map((m) => m.rota).join(",") === "/fila-kanban,/importar-planilha,/relatorios,/painel-administrador,/painel-administrador/26-etapas");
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
  menusVisiveis({ ...dono, menusEfetivos: { painel: true, auditoria: true, organograma: true } }).length === 5
);
const bloqueadoNoBanco = { permissoesEfetivas: { gerenciarUsuarios: false }, menusEfetivos: { painel_admin: false }, menusPermitidos: { painel_admin: false } };
conferir("gerente entra mesmo com bloqueio gravado", menusVisiveis({ cargo: "gerente_vendas_externo", role: "gerencia", ...bloqueadoNoBanco }).some((m) => m.id === "painel_admin"));
conferir("gerência legada entra", menusVisiveis({ role: "gerencia", ...bloqueadoNoBanco }).some((m) => m.id === "painel_admin"));
conferir("e-mail do Dono entra com qualquer cargo", menusVisiveis({ email: EMAIL_DONO, role: "assistente", ...bloqueadoNoBanco }).some((m) => m.id === "painel_admin"));
const coordenador = { cargo: "coordenador_vendas", role: "coordenador" };
conferir("coordenador vê Kanban, importação e 26 etapas", menusVisiveis(coordenador).map((m) => m.id).join(",") === "fila_kanban,importar_planilha,relatorios,painel_etapas");
const veRelatorio = (role) => menusVisiveis({ role, menusPermitidos: { relatorios: true } }).some((m) => m.id === "relatorios");
conferir("Relatórios: gerência, coordenação e análise veem; assistente e corretor não, nem com a chave ligada", ["gerencia", "coordenador", "analista"].every(veRelatorio) && !veRelatorio("assistente") && !veRelatorio("corretor"));
conferir("rota de relatórios é protegida pelo menu próprio", menuDaRota("/relatorios").id === "relatorios");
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
const { regraPadrao, montarPainel, lerDadosRegra, resumirMudancas } = lib("etapas/regras");
const { rotearPasta, montarMensagem, aplicarLigacao } = lib("services/taskRouter");

conferir("27 etapas, sem código repetido", ETAPAS_26.length === 27 && new Set(ETAPAS_26.map((e) => e.codigo)).size === 27);
conferir("painel sem nada salvo tem 27 cards, com a 2.04 logo antes da 2.05", montarPainel([]).length === 27 && montarPainel([]).map((r) => r.codigo).join().includes("1.17,2.04,2.05,"));
conferir("toda etapa tem ação e mensagem sugeridas", ETAPAS_26.every((e) => regraPadrao(e.codigo).acao && Object.values(regraPadrao(e.codigo).mensagens).every(Boolean)));
conferir("3.07 tem os dois modos", Object.keys(regraPadrao("3.07").mensagens).join(",") === "lancamento,ajuste");
conferir("desistência: com crédito arquiva, sem crédito cancela", regraPadrao("2.05").seNaoContinuar === "0.15" && regraPadrao("0.07").seNaoContinuar === "3.99");
conferir("nenhuma sugestão fala em ligação", ETAPAS_26.every((e) => Object.values(regraPadrao(e.codigo).mensagens).every((m) => !/telefone|ligação|conversamos|nossa conversa/i.test(m))));

const regra = (praca, produto, nome) => ({ ...regraPadrao("2.05"), id: praca || produto ? `2.05__${nome}` : "2.05", praca, produto, colaboradorNome: nome });
const regras = [regra("", "", "Geral"), regra("Serra", "", "Praça"), regra("", "Morada Vitória", "Produto")];
const quem = (pasta, catalogo) => {
  const r = rotearPasta(regras, { etapa: "2.05 - Crédito Aprovado", ...pasta }, catalogo);
  return `${r.prioridade}:${r.regra.colaboradorNome}`;
};
conferir("card de praça vence o de produto", quem({ produto: "MORADA DE VITÓRIA", praca: "Serra" }) === "2:Praça");
conferir("card só de produto vale fora daquela praça", quem({ produto: "MORADA DE VITÓRIA", praca: "Vila Velha" }) === "3:Produto");
conferir("praça vem do catálogo de empreendimentos", quem({ produto: "Colibris" }, [{ nome: "Colibris", praca: "Serra" }]) === "2:Praça");
conferir("sem card específico, vale a regra geral", quem({ produto: "Outro", praca: "Vila Velha" }) === "4:Geral");
conferir("sem nada salvo, vale a sugestão", rotearPasta([], { etapa: "0.99" }).regra.cargo === "analista");
conferir("etapa fora das 26 não é roteada", rotearPasta(regras, { etapa: "7.77" }) === null);
conferir("card salvo substitui a sugestão sem duplicar", montarPainel(regras).length === 29);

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
conferir("observação entra literal em texto do gestor", montarMensagem({ mensagens: { padrao: "Oi.\n\nObservação:\n{observacao}" } }, { etapa: "0.07", observacao: "Falta $& o RG" }).endsWith("Observação:\nFalta $& o RG"));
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
    collection: () => ({ doc: ref, where: (campo, _op, valor) => ({ campo, valor }) }),
    runTransaction: (fn) =>
      fn({
        get: async (r) =>
          r.campo
            ? { docs: [...docs].filter(([, d]) => d[r.campo] === r.valor).map(([id, d]) => ({ id, data: () => d })) }
            : { exists: docs.has(r.id), data: () => docs.get(r.id) },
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
const extra = await salvar(null, { praca: "Serra" }, "2.05__serra");
conferir("criar card não depende da versão do principal", !extra.erro && extra.ultimaAlteracao.resumo.startsWith("Card criado."));
banco.docs.set(extra.id, { ...banco.docs.get(extra.id), removida: true });
conferir(
  "card excluído por outra pessoa não renasce",
  (await salvar(extra.ultimaAlteracao.em, { praca: "Serra" }, extra.id)).conflito === true
);
conferir("card de outra etapa é recusado", (await salvar(null, {}, "0.01__x")).status === 400);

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
2.04|analista|3|2.05,3.10|3.99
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
conferir(`as 26 etapas seguem a matriz oficial ${divergentes.join(" ; ")}`, MATRIZ.length === 27 && !divergentes.length);
conferir("destino especial é aceito pela API", typeof lerDadosRegra(regraPadrao("2.07")) === "object");
conferir("0.99 não promete aprovação nem pasta completa", !/aprovad|completa/i.test(regraPadrao("0.99").mensagens.padrao));
conferir('3.07 lançamento nunca diz "correto"', !/corret[oa]\b/i.test(regraPadrao("3.07").mensagens.lancamento));
conferir("5.03 traz a ordem de assinatura", /1º Corretor[\s\S]*2º Fiador[\s\S]*3º 1º Proponente[\s\S]*4º 2º Proponente/.test(regraPadrao("5.03").mensagens.padrao));
conferir("5.05 pede o e-mail completo com a carta", /e-mail completo/.test(regraPadrao("5.05").mensagens.padrao) && /boas-vindas/.test(regraPadrao("5.05").mensagens.padrao));

// ---------------------------------------------------------------------------- distribuição da equipe
const { pracaDaPasta, responsavelPadrao } = lib("services/taskRouter");
const quemCuida = (produto, praca = "", cargo = "assistente") => responsavelPadrao(cargo, pracaDaPasta(produto, praca));
conferir("Morada Vitória, Vitória e Jardim Camburi → Catharina", [quemCuida("Morada Vitória"), quemCuida("Outro", "Vitória"), quemCuida("Outro", "Loja Jardim Camburi")].every((n) => n === "Catharina"));
conferir("Vila Velha → Eliane", ["Vista do Arvoredo", "VISTA DOS ARAÇÁS", "Passeio das Águas"].every((p) => quemCuida(p) === "Eliane") && quemCuida("Outro", "Vila Velha") === "Eliane");
conferir("Serra → Catharina", ["Vista dos Colibris", "Vista Tropical", "Residencial Colina das Amoras"].every((p) => quemCuida(p) === "Catharina") && quemCuida("Outro", "Serra") === "Catharina");
conferir("etapa de analista → Paulo", quemCuida("Vista dos Colibris", "", "analista") === "Paulo");
const daEtapa = (codigo, praca) => responsavelPadrao(regraPadrao(codigo).cargo, praca, codigo);
conferir("etapas de assistente seguem a praça", ["0.01", "0.07", "0.10", "1.17", "2.05", "3.07", "3.10", "3.11"].every((c) => regraPadrao(c).cargo === "assistente" && daEtapa(c, "Serra") === "Catharina" && daEtapa(c, "Vila Velha") === "Eliane" && daEtapa(c, "Vitória") === "Catharina" && daEtapa(c, "Jardim Camburi") === "Catharina"));
conferir("etapas da Andressa em qualquer praça", ["0.04", "0.15", "2.04", "2.07", "2.08", "2.09", "5.03", "5.04", "5.05", "5.06", "5.07", "5.17", "9.01", "9.09"].every((c) => PRACAS_OFICIAIS.every((p) => daEtapa(c, p) === "Andressa")));
conferir("3.99 → Paulo em qualquer praça", PRACAS_OFICIAIS.every((p) => daEtapa("3.99", p) === "Paulo"));
conferir("cargo acompanha a pessoa fixa", ["0.04", "0.15", "2.09", "5.03", "9.09"].every((c) => regraPadrao(c).cargo === "analista") && regraPadrao("3.99").cargo === "coordenador");
conferir("praça desconhecida fica sem responsável", quemCuida("Outro", "Linhares") === "");

// ---------------------------------------------------------------------------- planilha
const { lerMatriz, codigoDaCelula, lerValor, lerData, limparLinha } = lib("kanban/planilha");
{
const escritas = ["2.04 - Análise de crédito na agência", "2.04 - Analise de credito na agencia", "Análise de crédito na agência", "ANALISE DE CREDITO NA AGENCIA", 2.04, "2,04"];
conferir("2.04 é reconhecida com e sem acento, pelo código ou pelo nome", escritas.every((x) => codigoDaCelula(x) === "2.04"));
const l = lerMatriz([["Etapa", "Cliente"], ["2.04 - Análise de crédito na agência", "Cliente Agência"]]);
conferir("linha da 2.04 é importada e aceita pelo servidor", l.ignoradas.length === 0 && l.linhas[0].etapa === "2.04" && limparLinha(l.linhas[0])?.etapa === "2.04");
const r = rotearPasta([], { etapa: "2.04", praca: "Serra" }).regra;
conferir("2.04 nasce na fila do analista, segue para 2.05 ou desiste na 3.99", r.cargo === "analista" && r.proximaEtapa === "2.05" && r.seNaoContinuar === "3.99" && /agência da Caixa/.test(r.mensagens.padrao));
}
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
    for (const [chave, v] of Object.entries(d)) {
      // "checklist.documentos" mexe dentro do mapa, como no Firestore.
      const partes = chave.split(".");
      const k = partes.pop();
      const alvo = partes.reduce((o, p) => (o[p] = { ...o[p] }), novo);
      const tipo = v?.constructor?.name;
      if (tipo === "DeleteTransform") delete alvo[k];
      else if (tipo === "ArrayRemoveTransform") alvo[k] = (alvo[k] ?? []).filter((x) => !v.elements.includes(x));
      else if (tipo === "NumericIncrementTransform") alvo[k] = (alvo[k] ?? 0) + v.operand;
      else alvo[k] = v?.elements ? [...(alvo[k] ?? []), ...v.elements] : v;
    }
    docs.set(caminho, novo);
  };
  const ref = (caminho) => ({
    set: async (d) => void docs.set(caminho, d),
    update: async (d) => aplicar(caminho, d),
    delete: async () => void docs.delete(caminho),
    path: caminho,
    id: caminho.split("/").pop(),
    collection: (sub) => ({
      doc: (id) => ref(`${caminho}/${sub}/${id ?? ++n}`),
      get: async () => ({
        docs: [...docs]
          .filter(([c]) => c.startsWith(`${caminho}/${sub}/`) && c.split("/").length === caminho.split("/").length + 2)
          .map(([c, d]) => ({ id: c.split("/").pop(), data: () => d })),
      }),
    }),
    // A leitura é uma foto do momento, como no Firestore.
    get: async () => {
      const foto = docs.get(caminho);
      return { exists: foto !== undefined, data: () => foto };
    },
  });
  return {
    docs,
    collection: (nome) => ({
      doc: (id) => ref(`${nome}/${id ?? `auto${++n}`}`),
      where: (campo, _op, valor) => ({
        get: async () => ({
          docs: [...docs].filter(([c, d]) => c.split("/").length === 2 && c.startsWith(`${nome}/`) && d[campo] === valor).map(([c, d]) => ({ id: c.split("/")[1], data: () => d })),
        }),
      }),
      get: async () => ({
        docs:
          nome === "users"
            ? [{ id: "uid-paulo", data: () => ({ nome: "Paulo Fianco", ativo: true }) }, { id: "uid-andressa", data: () => ({ nome: "Andressa Teste", ativo: true }) }]
            : [...docs].filter(([c]) => c.split("/").length === 2 && c.startsWith(`${nome}/`)).map(([c, d]) => ({ id: c.split("/")[1], data: () => d })),
      }),
    }),
    getAll: async (...refs) => Promise.all(refs.map((r) => r.get())),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d), create: (r, d) => r.set(d), update: (r, d) => r.update(d), delete: (r) => r.delete() }),
    batch: () => {
      const acoes = [];
      return {
        create: (r, d) => acoes.push(() => {
          if (docs.has(r.path)) throw new Error("já existe");
          docs.set(r.path, d);
        }),
        update: (r, d) => acoes.push(() => aplicar(r.path, d)),
        set: (r, d, op) => acoes.push(() => void docs.set(r.path, op?.merge ? { ...docs.get(r.path), ...d } : d)),
        commit: async () => acoes.forEach((a) => a()),
      };
    },
  };
}
const fila = bancoDaFila();
const manual = { codigo: "0.07", acao: "regra do gestor", praca: "", produto: "", colaboradorId: "", colaboradorNome: "", cargo: "assistente", mensagens: {} };
fila.docs.set("configuracoes_etapas/0.07", manual);
const base = lida.linhas[0];
const r1 = await importarPastas(fila, [base, { ...base, cliente: "Maria", etapa: "0.07" }, { ...base, cliente: "Ana", etapa: "0.99" }], "dia1.xlsx", autor, "2026-12-01T12:00:00.000Z");
conferir("1ª importação cria as pastas", r1.novas === 3 && r1.atualizadas === 0);
conferir("grava a política só das etapas sem regra", r1.regrasSugeridas.join(",") === "0.99,2.05" && fila.docs.get("configuracoes_etapas/2.05").origem === "sugerida_ia");
conferir("regra salva pelo gestor fica intacta", fila.docs.get("configuracoes_etapas/0.07") === manual);
conferir("etapa de analista nasce com o Paulo", fila.docs.get("configuracoes_etapas/0.99").colaboradorNome === "Paulo Fianco");
conferir("etapa de assistente nasce sem pessoa fixa", fila.docs.get("configuracoes_etapas/2.05").colaboradorId === "");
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
const semPendencia = documentosDaPasta(card({ etapa: "5.03", observacao: "", historicoImportacoes: [] }));
conferir("a partir da 2.00 sem pendência, o checklist fica vazio", semPendencia.length === 0);
const antigos = ["Conferir cadastro", "Conferir documentos", "Virar pasta", "Conferir cadastro no Portal", "Conferir os documentos anexados", "Virar a pasta para 0.99 / cobrar virada"];
const comGenericos = documentosDaPasta(card({ etapa: "0.01", observacao: "", historicoImportacoes: [], documentosExtras: antigos, documentosEspecificos: antigos.map((texto, i) => ({ id: "g" + i, texto, criadoEm: "", autorNome: "IA", origem: "ia" })) }));
conferir("itens genéricos já gravados não aparecem no checklist", comGenericos.map((d) => d.id).join() === DOCUMENTOS_BASICOS.map((d) => d.id).join());
conferir("a regra padrão da 0.01 não traz os passos genéricos", !/Conferir cadastro no Portal|Conferir os documentos anexados|Virar a pasta para 0\.99 \/ cobrar/.test(lib("etapas/regras").regraPadrao("0.01").acao));
conferir("a 0.99 traz a lista básica em aberto", documentosDaPasta(card({ etapa: "0.99", observacao: "", historicoImportacoes: [] })).length === DOCUMENTOS_BASICOS.length);
conferir("antes da 2.00, etapa fora da relação continua sem a lista", documentosDaPasta(card({ etapa: "0.15", observacao: "", historicoImportacoes: [] })).length === 0);
conferir("checklist sem frases instrucionais", ETAPAS_26.every((e) => e.passos.every((p) => !/^se |ligar|gatilho|alerta/i.test(p))));
conferir("mensagem do card não cita empreendimento nem unidade", !/Vista dos Colibris|unidade 301/.test(mensagemDaPasta(regraPadrao("2.05"), card())));

filaPortal.docs.get(`pastas_operacionais/${idDaPasta(p1)}`).checklist = { documentos: ["renda"] };
await importarPastas(filaPortal, [{ ...p1, etapa: "0.07" }], "portal3.xlsx", autor, "2026-12-03T12:00:00.000Z");
conferir("reimportar preserva o que já foi baixado", filaPortal.docs.get(`pastas_operacionais/${idDaPasta(p1)}`).checklist.documentos[0] === "renda");

const fala = mensagemDaPasta(regraPadrao("3.99"), card({ etapa: "3.99", observacao: "Solicitada por outra equipe" }), { falouPorTelefone: true });
conferir("3.99 de outra equipe explica a regra dos 30 dias", /30 dias/.test(fala) && /conversamos por telefone/.test(fala));
conferir("card distribui pela política", distribuir(card(), [], []).responsavel === "Catharina");
conferir("card de etapa da Andressa ignora a praça", distribuir(card({ etapa: "5.03" }), [], []).responsavel === "Andressa");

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

const e1 = await excluirLote(base_lotes, l1.importId, autor);
conferir("excluir lote não remove card que veio de outra planilha", e1.removidas === 0 && e1.restauradas === 2);
conferir("pasta antiga volta ao que era, com o checklist", pastaDe(antiga).etapa === "0.04" && pastaDe(antiga).observacao === "Original" && pastaDe(antiga).corretor === "Corretor A" && pastaDe(antiga).etapaDesde === "2026-11-01T15:00:00.000Z" && pastaDe(antiga).historicoImportacoes.length === 1 && pastaDe(antiga).checklist.documentos[0] === "renda");
conferir("card criado no lote excluído passa a ser do seguinte", pastaDe(nova).importIdOrigem === l2.importId && pastaDe(nova).observacao === "Do lote 2" && pastaDe(nova).criadoEm === "2026-12-02T12:00:00.000Z");
const e2 = await excluirLote(base_lotes, l2.importId, autor);
conferir("card que só existia pelo lote é removido", e2.removidas === 1 && e2.restauradas === 0 && !pastaDe(nova) && !!pastaDe(antiga));
conferir("lote sai da lista e não exclui duas vezes", (await listarLotes(base_lotes)).length === 0 && (await excluirLote(base_lotes, l2.importId, autor)) === null);

const l3 = await importarPastas(base_lotes, [{ ...antiga, etapa: "0.07", observacao: "Três", dataEtapa: null }], "lote3.xlsx", autor, "2026-12-03T12:00:00.000Z");
await importarPastas(base_lotes, [{ ...antiga, etapa: "1.17", observacao: "Quatro", dataEtapa: null }], "lote4.xlsx", autor, "2026-12-04T12:00:00.000Z");
const l4 = (await listarLotes(base_lotes))[0];
await excluirLote(base_lotes, l4.importId, autor);
conferir("excluir o mais recente volta ao lote anterior", pastaDe(antiga).etapa === "0.07" && pastaDe(antiga).observacao === "Três" && pastaDe(antiga).etapaDesde === "2026-12-03T12:00:00.000Z" && pastaDe(antiga).historicoImportacoes.at(-1).importId === l3.importId);

const inicial = bancoDaFila();
const chaveAntiga = `pastas_operacionais/${idDaPasta(antiga)}`;
inicial.docs.set(chaveAntiga, {
  ...antiga, etapaDesde: "2026-11-01T15:00:00.000Z", criadoEm: "2026-11-01T12:00:00.000Z", atualizadoEm: "2026-11-01T12:00:00.000Z", importIdOrigem: "inicial",
  historicoImportacoes: [{ dataHora: "2026-11-01T12:00:00.000Z", nomeArquivo: "velha.xlsx", etapa: "0.04", observacao: "Original", importId: "inicial" }],
});
inicial.docs.set("lotes_importacao/inicial", { importId: "inicial", dataHoraImportacao: "2026-11-01T12:00:00.000Z" });
const depois = await importarPastas(inicial, [{ ...antiga, etapa: "0.07", corretor: "", dataEtapa: null }], "nova.xlsx", autor, "2026-12-01T12:00:00.000Z");
await excluirLote(inicial, "inicial", autor);
const resto = inicial.docs.get(chaveAntiga);
conferir("excluir o lote inicial não carrega dados dele para o card", resto.etapa === "0.07" && resto.corretor === "" && resto.importIdOrigem === depois.importId);

// ---------------------------------------------------------------------------- log de auditoria
const { marcarChecklist, marcarDocumento } = lib("server/pastas");
const { ETAPAS_26: ETAPAS_LOG } = lib("etapas/catalogo");
const audit = bancoDaFila();
const eventos = () => [...audit.docs].filter(([c]) => c.startsWith("eventos_auditoria/")).map(([, d]) => d);
const doTipo = (t) => eventos().filter((e) => e.tipoEvento === t);
const p = { ...base, cliente: "Pasta Log", etapa: "2.05", dataEtapa: null };
const la = await importarPastas(audit, [p], "a.xlsx", autor, "2026-12-01T12:00:00.000Z");
const criada = doTipo("IMPORTACAO_CRIADA")[0];
conferir("criação registra autor, responsável e horário do servidor", criada.autorUid === autor.uid && !!criada.responsavelNome && criada.etapaCodigo === "2.05" && criada.pastaId === idDaPasta(p) && criada.criadoEm.constructor.name === "ServerTimestampTransform");

audit.docs.set("configuracoes_etapas/3.07", { codigo: "3.07", cargo: "analista", colaboradorId: "uid-x", colaboradorNome: "Xis Silva", praca: "", produto: "", acao: "a", mensagens: {} });
const lb = await importarPastas(audit, [{ ...p, etapa: "3.07" }], "b.xlsx", autor, "2026-12-02T12:00:00.000Z");
const troca = doTipo("ETAPA_ALTERADA")[0];
conferir("troca de etapa guarda a responsável nova e a anterior", troca.responsavelUid === "uid-x" && troca.detalhes.etapaAnterior === "2.05" && troca.detalhes.etapaNova === "3.07" && troca.detalhes.responsavelAnteriorNome === criada.responsavelNome);
audit.docs.get("configuracoes_etapas/3.07").colaboradorNome = "Outra Pessoa";
conferir("mudar a regra não reescreve o passado", troca.responsavelNome === "Xis Silva");

const passo = ETAPAS_LOG.find((e) => e.codigo === "3.07").passos[0];
await marcarChecklist(audit, idDaPasta(p), "3.07", [passo], autor);
await marcarChecklist(audit, idDaPasta(p), "3.07", [passo], autor);
await marcarChecklist(audit, idDaPasta(p), "3.07", [], autor);
conferir("checklist registra só o que mudou", doTipo("CHECKLIST_MARCADO").length === 1 && doTipo("CHECKLIST_DESMARCADO").length === 1 && doTipo("CHECKLIST_MARCADO")[0].detalhes.item === passo);
await importarPastas(audit, [{ ...p, etapa: "0.07" }], "c.xlsx", autor, "2026-12-03T12:00:00.000Z");
await marcarDocumento(audit, idDaPasta(p), "renda", true, autor);
await marcarDocumento(audit, idDaPasta(p), "renda", true, autor);
await marcarDocumento(audit, idDaPasta(p), "renda", false, autor);
conferir("documento marcado e desmarcado, sem repetir", doTipo("CHECKLIST_MARCADO").length === 2 && doTipo("CHECKLIST_DESMARCADO").length === 2 && audit.docs.get(`pastas_operacionais/${idDaPasta(p)}`).checklist.documentos.length === 0);

const antesDaExclusao = eventos().length;
await excluirLote(audit, lb.importId, autor);
await excluirLote(audit, la.importId, autor);
conferir("excluir lote acrescenta eventos e não apaga nenhum", eventos().length === antesDaExclusao + 2 && doTipo("LOTE_EXCLUIDO").every((e) => e.detalhes.resultado === "restaurada"));

const semLog = bancoDaFila();
const original = semLog.collection;
semLog.collection = (nome) => {
  if (nome === "eventos_auditoria") throw new Error("log fora do ar (simulado)");
  return original(nome);
};
const erroOriginal = console.error;
console.error = () => {};
const semRegistro = await importarPastas(semLog, [p], "d.xlsx", autor, "2026-12-04T12:00:00.000Z");
console.error = erroOriginal;
conferir("falha no log não derruba a importação", semRegistro.novas === 1 && semLog.docs.has(`pastas_operacionais/${idDaPasta(p)}`));

// ---------------------------------------------------------------------------- notas e "Aguardando"
const { adicionarNota, colocarEmAguardando, retomarPasta, retornarVencidas } = lib("server/operacao");
const { emEspera, prazoDeEspera } = lib("kanban/espera");
const esp = bancoDaFila();
const logs = (t) => [...esp.docs].filter(([c, d]) => c.startsWith("eventos_auditoria/") && d.tipoEvento === t).map(([, d]) => d);
const q = { ...base, cliente: "Pasta Espera", etapa: "2.05", observacao: "Aguardar fluxo", motivo: "", dataEtapa: null };
const idq = idDaPasta(q);
const card2 = () => esp.docs.get(`pastas_operacionais/${idq}`);
const imp = (linha, dia) => importarPastas(esp, [linha], `${dia}.xlsx`, autor, `2026-12-${dia}T12:00:00.000Z`);
const esperar = (dia) => colocarEmAguardando(esp, idq, "Falei com o corretor", autor, `2026-12-${dia}T13:00:00.000Z`);
const l01 = await imp(q, "01");

await adicionarNota(esp, idq, "Primeira nota", autor, "2026-12-01T13:00:00.000Z");
await adicionarNota(esp, idq, "Segunda nota", autor, "2026-12-01T14:00:00.000Z");
conferir("nota guarda autor, etapa e hora, só acrescentando", card2().notasOperacionais.map((n) => n.texto).join("|") === "Primeira nota|Segunda nota" && card2().notasOperacionais[0].autorUid === autor.uid && card2().notasOperacionais[0].etapaCodigo === "2.05" && logs("NOTA_ADICIONADA").length === 2);

conferir("vai para aguardando com o SLA da etapa", (await esperar("01")) === "ok" && card2().statusOperacional === "AGUARDANDO" && card2().aguardandoPrazoEm === "2026-12-08T13:00:00.000Z" && card2().aguardandoPorUid === autor.uid && logs("STATUS_AGUARDANDO")[0].detalhes.slaDias === 5);
conferir("etapa sem SLA aguarda 5 dias e não repete quem já aguarda", prazoDeEspera("3.99", "2026-12-01T00:00:00.000Z").dias === 5 && (await esperar("02")) === "ja_aguardando");

await imp(q, "02");
conferir("planilha sem novidade mantém aguardando, com as notas", card2().statusOperacional === "AGUARDANDO" && card2().aguardandoDesde === "2026-12-01T13:00:00.000Z" && card2().notasOperacionais.length === 2);

await imp({ ...q, observacao: "Fluxo novo" }, "03");
conferir("observação nova devolve à fila", card2().statusOperacional === "ATIVO" && card2().retornoMotivo === "OBSERVACAO_ALTERADA" && !card2().aguardandoPrazoEm && card2().notasOperacionais.length === 2);
await esperar("03");
await imp({ ...q, observacao: "Fluxo novo", etapa: "3.07" }, "04");
conferir("troca de etapa devolve à fila", card2().retornoMotivo === "ETAPA_ALTERADA" && card2().statusOperacional === "ATIVO");

await esperar("04");
const lista = await lib("server/pastas").listarPastas(esp);
conferir("antes do prazo continua fora da fila", (await retornarVencidas(esp, lista, "2026-12-05T00:00:00.000Z")) === lista && emEspera(card2(), new Date("2026-12-05T00:00:00.000Z")));
const depoisDoPrazo = await retornarVencidas(esp, lista, "2026-12-20T00:00:00.000Z");
conferir("prazo vencido devolve à fila, registrado pelo sistema", card2().retornoMotivo === "PRAZO_VENCIDO" && depoisDoPrazo[0].statusOperacional === "ATIVO" && logs("RETORNO_FILA_ATIVA").at(-1).autorUid === "sistema" && logs("RETORNO_FILA_ATIVA").length === 3);

await esperar("05");
conferir("volta manual", (await retomarPasta(esp, idq, autor)) && card2().retornoMotivo === "MANUAL" && !(await retomarPasta(esp, idq, autor)) && logs("RETORNO_FILA_ATIVA").length === 4);

for (const lote of await listarLotes(esp)) if (lote.importId !== l01.importId) await excluirLote(esp, lote.importId, autor);
const resultado = await excluirLote(esp, l01.importId, autor);
conferir("card com nota não é apagado com o lote", resultado.preservadas === 1 && resultado.removidas === 0 && card2().notasOperacionais.length === 2 && card2().historicoImportacoes.length === 0 && !card2().importIdOrigem);
await imp(q, "09");
conferir("reimportar a pasta preservada mantém as notas", card2().notasOperacionais.length === 2 && card2().historicoImportacoes.length === 1);

// ---------------------------------------------------------------------------- exportações do CRM
const CRM = ["Data Inclusão","Assessoria","Número","Tipo","Regional","Cidade do empreendimento","Empreendimento","Fase","Bloco","Unidade","1º Proponente","CPF / CNPJ (1º Prop)","RG (1º Prop)","Estado Civil (1º Prop)","E-mail (1º Prop)","Telefone 1 (1º Prop)","Telefone 2 (1º Prop)","Logradouro (1º Prop)","Cidade (1º Prop)","Bairro (1º Prop)","CEP (1º Prop)","Número (1º Prop)","2º Proponente","CPF / CNPJ (2º Prop)","RG (2º Prop)","Estado Civil (2º Prop)","E-mail (2º Prop)","Telefone 1 (2º Prop)","3º Proponente","CPF / CNPJ (3º Prop)","RG (3º Prop)","Estado Civil (3º Prop)","E-mail (3º Prop)","Telefone 1 (3º Prop)","Grupo de etapa","Etapa do processo","Motivo","Dt. inclusão etapa","Prazo da etapa","Prazo da etapa (dias)","Banco empreend.","Associativo","Lote associativo","Banco","Data envio banco","Restrição cadastral?","Utilização FGTS?","Tipo de renda","Previsão assinatura","Data assinatura cliente","Data da venda","VGV","Saldo devedor","Valor atualizado do contrato","Modalidade","Data congelamento","Valor subsidio","Valor FGTS","Valor recurso próprio","Valor subsídio negociado","Valor FGTS negociado","Financiamento negociado","Vlr. recurso próprio negociado","Valor total negociado","Financ. Creditado pelo banco","Valor CRI","Taxa banco","Taxa VMD","Valor outras taxas","Num. Contrato Ag. Fin.","Valor ITBI","Status do contrato","Valor avaliação","Valor terreno","Total pago contratual","Total pago não contratual","Total pago contrato","Percentual pro soluto","Valor juros","Valor multa","Responsáveis pela pasta","Responsável pela última alteração","Data histórico","Data Pgto. VMD","Data emissão do contrato","Corretor","Unidade liberada para vistoria","Unidade liberada para entrega","Etapa vistoria atual","Data do Sinal","Validade da Aprovação","Prazo Financiamento","Capacidade Máxima","Renda Familiar","Observação"];
const doCrm = {
  "Data Inclusão": "09/11/2026", "Número": "\u00a0A000000001", "Cidade do empreendimento": "Vitória", "Empreendimento": "Vista dos Colibris",
  "Fase": "Fase 1", "Bloco": "02", "Unidade": "101", "1º Proponente": "Conceição Fictícia\u00a0", "Número (1º Prop)": "77",
  "Grupo de etapa": "Crédito", "Etapa do processo": "3.07 - Fluxo ajustado", "Motivo": "Análise", "Dt. inclusão etapa": "04/11/2026",
  "Financiamento negociado": "180.000,00", "Valor avaliação": "230.000,00", "Responsáveis pela pasta": "Equipe", "Corretor": "Imobiliária X",
  "Renda Familiar": "6.500,00", "Observação": 'Cliente disse "vou mandar; hoje, sem falta',
};
const linhaCrm = CRM.map((c) => doCrm[c] ?? "");
const arquivo = (name, bytes) => ({ name, arrayBuffer: async () => bytes });
const esperado = (l) =>
  l.numero === "A000000001" && l.cliente === "Conceição Fictícia" && l.etapa === "3.07" && l.dataInclusao === "2026-11-09" && l.dataEtapa === "2026-11-04" &&
  l.financiamento === "180.000,00" && l.renda === 6500 && l.avaliacao === 230000 && l.praca === "Vitória" && l.unidade === "Bloco 02 - 101";
// Como o CRM grava o ".xls": TSV em Windows-1252, linhas terminadas em CR e um tab sobrando no fim.
const tsv = Buffer.from([CRM, linhaCrm, linhaCrm.map((v, i) => (CRM[i] === "Número" ? "\u00a0A000000002" : v))].map((l) => l.join("\t") + "\t").join("\r") + "\r\n", "latin1");
const doTsv = await lerArquivo(arquivo("10-12-2026.xls", tsv));
conferir(".xls em texto Windows-1252: acentos, datas em dia/mês, CR e tab sobrando", doTsv.linhas.length === 2 && doTsv.ignoradas.length === 0 && esperado(doTsv.linhas[0]) && doTsv.linhas[0].observacao === doCrm["Observação"]);
conferir("o espaço sem quebra sai do Número e o ID não muda", doTsv.linhas[0].numero === "A000000001" && idDaPasta(doTsv.linhas[0]) === idDaPasta({ ...doTsv.linhas[0], numero: "A000000001" }) && doTsv.linhas[1].numero === "A000000002");
conferir("reconhece as colunas do CRM sem confundir com as parecidas", doTsv.ausentes.length === 0 && ["Número", "1º Proponente", "Etapa do processo", "Cidade do empreendimento", "Dt. inclusão etapa", "Responsáveis pela pasta"].every((t) => doTsv.reconhecidas.some((c) => c.titulo === t)));
const livroCrm = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(livroCrm, XLSX.utils.aoa_to_sheet([CRM, linhaCrm]), "registros");
const xlsxCrm = XLSX.write(livroCrm, { type: "buffer", bookType: "xlsx" });
const doDuplo = await lerArquivo(arquivo("10-12-2026.XLS.xlsx", xlsxCrm));
const numerico = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(numerico, XLSX.utils.aoa_to_sheet([CRM, linhaCrm.map((v, i) => (CRM[i] === "Financiamento negociado" ? 180000 : v))]), "r");
conferir("financiamento numérico do .xlsx sai como no .xls", esperado((await lerArquivo(arquivo("n.xlsx", XLSX.write(numerico, { type: "buffer", bookType: "xlsx" })))).linhas[0]));
conferir(".xls.xlsx com as 95 colunas", CRM.length === 95 && esperado(doDuplo.linhas[0]));
conferir("o conteúdo decide o formato, não a extensão", esperado((await lerArquivo(arquivo("renomeado.xls", xlsxCrm))).linhas[0]));
const binario = XLSX.write(livroCrm, { type: "buffer", bookType: "biff8" });
conferir(".xls binário do Excel", binario[0] === 0xd0 && esperado((await lerArquivo(arquivo("antigo.xls", binario))).linhas[0]));
const utf8 = Buffer.from("\ufeff" + [CRM, linhaCrm].map((l) => l.join("\t")).join("\n"), "utf8");
conferir(".tsv em UTF-8", esperado((await lerArquivo(arquivo("base.tsv", utf8))).linhas[0]));
const virgula = Buffer.from('Etapa,Cliente,Observação\n0.80,Ana,"Falta IR, RG e ""holerite"""\n', "utf8");
conferir(".csv com vírgula e aspas continua valendo", (await lerArquivo(arquivo("velha.csv", virgula))).linhas[0].observacao === 'Falta IR, RG e "holerite"');
let recusado = "";
await lerArquivo(arquivo("nota.pdf", tsv)).catch((e) => (recusado = e.message));
conferir("outras extensões são recusadas", recusado.startsWith("Formato não aceito"));

// ---------------------------------------------------------------------------- mensagem padrão do card
const { mensagensSugeridas, semRodape } = lib("etapas/mensagens");
const { listarRegras } = lib("server/etapas");
conferir("nenhuma sugestão cola a observação", ETAPAS_26.every((e) => !/\{observacao\}|abaixo/.test(Object.values(mensagensSugeridas(e.codigo)).join())));
const pedir = card({ etapa: "0.01", observacao: "Recado interno da equipe", motivo: "", historicoImportacoes: [], checklist: { documentos: ["renda"] } });
const padrao = mensagemDaPasta(regraPadrao("0.01"), pedir);
conferir("pendentes em tópicos, antes da pergunta final", padrao.includes("• Carteira de Trabalho") && !padrao.includes("• Comprovante de Renda") && !padrao.includes("Recado interno") && !padrao.includes("Conferir cadastro") && padrao.endsWith(`virar a pasta para 0.99?\n\n${lib("etapas/mensagens").RODAPE_CADASTRO_INICIAL}`));
const marcadosTodos = mensagemDaPasta(regraPadrao("0.01"), pedir, { documentos: { pendentes: [], concluidos: ["x"] } });
conferir("tudo marcado: conferência ok, sem pedir documento", marcadosTodos.includes("está ok") && !marcadosTodos.includes("•") && !marcadosTodos.includes("faltam"));
const antigaComBloco = { ...regraPadrao("0.01"), mensagens: { padrao: "Olá! Texto do gestor.\n\nObservação:\n{observacao}" } };
const doGestor = mensagemDaPasta(antigaComBloco, pedir);
conferir("regra gravada com o bloco também sai sem ele", !doGestor.includes("Recado") && !doGestor.includes("Observação") && doGestor.startsWith("Olá! Texto do gestor.") && semRodape(doGestor).endsWith("darmos andamento?"));
conferir("etapa encerrada não cobra documento", !mensagemDaPasta(regraPadrao("3.99"), card({ etapa: "3.99", observacao: "Falta DARF de pagamento", historicoImportacoes: [] })).includes("•"));
const bancoRegras = bancoDaFila();
bancoRegras.docs.set("configuracoes_etapas/0.07", { codigo: "0.07", origem: "sugerida_ia", mensagens: { padrao: "velho {observacao}" } });
bancoRegras.docs.set("configuracoes_etapas/0.04", { codigo: "0.04", mensagens: { padrao: "do gestor" } });
const lidas = await listarRegras(bancoRegras);
conferir("sugestão nunca salva usa o texto atual; a do gestor fica", lidas.find((x) => x.codigo === "0.07").mensagens.padrao === mensagensSugeridas("0.07").padrao && lidas.find((x) => x.codigo === "0.04").mensagens.padrao === "do gestor" && bancoRegras.docs.get("configuracoes_etapas/0.07").mensagens.padrao === "velho {observacao}");

// ---------------------------------------------------------------------------- mensagem com IA
const { checklistDoCard } = lib("kanban/checklist");
const pastaIa = card({
  etapa: "0.01", observacao: "Cliente viaja sexta. CPF 123.456.789-09", motivo: "", historicoImportacoes: [], checklist: { documentos: ["renda"] },
  notasOperacionais: [{ id: "n", texto: "Corretor pediu retorno no (27) 99999-8888", autorUid: "u", autorNome: "Eliane", etapaCodigo: "0.01", criadoEm: "2026-12-01T12:00:00.000Z" }],
});
const gravado = checklistDoCard(pastaIa);
conferir("checklist separa pendentes e concluídos pelo que está gravado", gravado.documentos.concluidos.join() === "Comprovante de Renda" && gravado.documentos.pendentes.length === DOCUMENTOS_BASICOS.length - 1 && gravado.passos.pendentes.length === 0);
const daTela = checklistDoCard(pastaIa, { documentos: { concluidos: ["Carteira de Trabalho", "Item inventado"] }, passos: { concluidos: [] } });
conferir("o que a tela mostra marcado vale, sem aceitar item que a pasta não tem", daTela.documentos.concluidos.join() === "Carteira de Trabalho" && daTela.documentos.pendentes.includes("Comprovante de Renda"));

const fetchReal = globalThis.fetch;
let enviado;
const responder = (saida) => (globalThis.fetch = async (_url, o) => {
  enviado = JSON.parse(JSON.parse(o.body).contents[0].parts[0].text);
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(saida) }] } }] }) };
});
process.env.GEMINI_API_KEY = "chave-de-teste";
responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [{ id: "D1", texto: "Ficha da Morar" }], fechamento: "Consegue enviar?", resumo: [] });
const comIa = await gerarComIA(pastaIa, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] });
conferir("IA recebe regra, próxima etapa, checklist, observação e anotações", enviado.regraDaEtapa.includes("0.99") && enviado.proximaEtapa.startsWith("0.99") && enviado.documentos.concluidos.join() === "Comprovante de Renda" && enviado.passos.pendentes.length === 0 && enviado.observacaoDaPlanilha.includes("viaja sexta") && enviado.anotacoesInternas.length === 1 && enviado.documentosConferidos === false);
conferir("CPF e telefone escritos no texto não vão para a IA", !JSON.stringify(enviado).includes("123.456") && !JSON.stringify(enviado).includes("99999-8888"));
conferir("documento pendente que a IA esquecer entra na lista", comIa.origem === "ia" && gravado.documentos.pendentes.slice(1).every((d) => comIa.mensagem.includes("• " + d)) && !comIa.mensagem.includes("• Comprovante de Renda") && comIa.mensagem.split("• ").length === gravado.documentos.pendentes.length + 1 && lib("etapas/mensagens").semRodape(comIa.mensagem).endsWith("Consegue enviar?"));
responder({ abertura: "Olá! Documentos conferidos.", topicos: [], fechamento: "Próximo passo: 0.99." });
const tudo = await gerarComIA(pastaIa, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: { documentos: { pendentes: [], concluidos: ["Ficha"] }, passos: { pendentes: [], concluidos: [] } } });
conferir("tudo marcado: sem lista, e a IA sabe que a conferência está ok", enviado.documentosConferidos === true && !tudo.mensagem.includes("•"));
const semAnexo = { documentos: { pendentes: ["Ficha da Morar", "Documento de Identificação (RG/CNH)"], concluidos: [] }, passos: { pendentes: [], concluidos: [] } };
const comAnexo = card({ etapa: "0.01", observacao: "Incluso anexo: FICHACADASTRAL.pdf", motivo: "", historicoImportacoes: [] });
responder({
  abertura: "Olá! Conferimos o cadastro de entrada, onde já consta a ficha. Vimos que você anexou o arquivo. Considerando a alteração de dados cadastrais, segue o que falta.\nConferimos a pasta no Portal.",
  topicos: [{ id: "D1", texto: "Ficha da Morar" }, { id: "D2", texto: "Documento de identificação com foto (RG ou CNH)" }],
  fechamento: "Recebemos o anexo. Consegue enviar e virar a pasta para 0.99?",
  jaAnexados: ["D1"],
});
const soFalta = await gerarComIA(comAnexo, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: semAnexo });
conferir("frase sobre o que já consta não chega ao corretor", !/já consta|anexou|[Rr]ecebemos|alteração de dados/.test(soFalta.mensagem) && soFalta.mensagem.startsWith("Conferimos a pasta") === false && soFalta.mensagem.includes("Conferimos a pasta no Portal.") && lib("etapas/mensagens").semRodape(soFalta.mensagem).endsWith("virar a pasta para 0.99?"));
conferir("item já anexado sai da lista da mensagem", !soFalta.mensagem.includes("Ficha da Morar") && soFalta.mensagem.includes("• Documento de identificação com foto"));
conferir("IA recebe o arquivo anexado, o enfoque e a exceção da conferência inicial", enviado.arquivosAnexados.join() === "FICHACADASTRAL.pdf" && !!enviado.enfoque && enviado.podeVirarSeJaEstiverCompleta === true && "colaborador" in enviado);
const falaNatural = "Oi, Eliane! Dá uma olhada no cadastro do Rodrigo no Portal e confere o FICHACADASTRAL.pdf. Se faltar algo, peça ao corretor e explique que ele precisa virar a pasta para 0.99.";
const comFala = async (orientacao) => {
  responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [], fechamento: "Consegue enviar?", orientacao });
  return gerarComIA({ ...comAnexo, observacao: "Segue para conferência" }, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: semAnexo, responsavel: "Eliane Souza" });
};
conferir("o parágrafo da IA chega inteiro e o responsável vai no pedido", (await comFala([falaNatural])).orientacao.join() === falaNatural && enviado.colaborador === "Eliane");
for (const [nome, ruim] of [["fórmula antiga", "Oi, Eliane! Para destravar a pasta de Rodrigo: confira."], ["envio mecânico", "Enviar ao corretor a mensagem abaixo e anotar o retorno no card."], ["virada pela equipe", "Oi! Avise que viramos a pasta quando ele mandar."], ["virar como tarefa", "Oi! Confira tudo. Virar a pasta para 0.99."]]) {
  conferir("parágrafo com " + nome + " é descartado", (await comFala([ruim])).orientacao.length === 0);
}
const virada = await (async () => {
  responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [], fechamento: "Envie que a equipe vai virar a etapa. Consegue enviar?" });
  return gerarComIA(comAnexo, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: semAnexo });
})();
conferir("a mensagem ao corretor não promete virada pela equipe", !/equipe vai virar/.test(virada.mensagem) && lib("etapas/mensagens").semRodape(virada.mensagem).endsWith("Consegue enviar?"));
const fonteIA = fs.readFileSync(path.join(raiz, "src/lib/server/ia.ts"), "utf8");
conferir("o prompt do card usa a voz do gestor e diz quem vira", fonteIA.includes("${QUEM_VIRA}") && fonteIA.includes("${VOZ}"));
responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [], fechamento: "Consegue enviar?" });
const iaSemAnexo = await gerarComIA({ ...comAnexo, observacao: "Segue para conferência" }, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: semAnexo });
conferir("sem anexo registrado, a IA não tira pendente da lista", iaSemAnexo.mensagem.includes("• Ficha da Morar"));
responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [{ id: "D1", texto: "Ficha da Morar" }], fechamento: "Consegue enviar?" });
const ficha = await gerarComIA(comAnexo, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: { documentos: { pendentes: ["Ficha da Morar (não precisa de assinatura)", "Extrato de FGTS"], concluidos: [] }, passos: { pendentes: [], concluidos: [] } } });
conferir("FICHACADASTRAL anexada tira a Ficha da Morar mesmo se a IA insistir", !ficha.mensagem.includes("Ficha da Morar") && ficha.mensagem.includes("• Extrato de FGTS"));
responder({ resumo: [] });
const erroReal = console.error;
console.error = () => {};
conferir("resposta incompleta da IA cai na mensagem das regras", (await gerarComIA(pastaIa, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] })).origem === "regras");
console.error = erroReal;
delete process.env.GEMINI_API_KEY;
globalThis.fetch = fetchReal;

// ---------------------------------------------------------------------------- restaurar o último salvo
{
const { restaurarSalvo, montarPainel, lerDadosRegra: lerDadosDaRegra } = lib("etapas/regras");
const { salvarRegra } = lib("server/etapas");
const banco = bancoFalso();
const noPainel = async () => montarPainel([...banco.docs].map(([id, d]) => ({ ...d, id }))).find((r) => r.id === "1.17");
const nunca = await noPainel();
const editado = { ...nunca, acao: "rascunho", mensagens: { padrao: "rascunho" }, sugestaoIA: "• gerada" };
const doCatalogo = restaurarSalvo(editado, nunca);
conferir("nunca salva: restaura o texto do catálogo", doCatalogo.acao === regraPadrao("1.17").acao && doCatalogo.mensagens.padrao === regraPadrao("1.17").mensagens.padrao && !doCatalogo.sugestaoIA);

const dados = lerDadosDaRegra({ ...nunca, acao: "Regra oficial", mensagens: { padrao: "Mensagem oficial" } });
await salvarRegra(banco, dados, "1.17", null, autor);
const salvo = await noPainel();
const depois = restaurarSalvo({ ...salvo, acao: "outra", mensagens: { padrao: "outra" }, sugestaoIA: "• não quis", cargo: "analista" }, salvo);
conferir("salva: restaura o que o gestor salvou, não o de fábrica", depois.acao === "Regra oficial" && depois.mensagens.padrao === "Mensagem oficial" && depois.sugestaoIA === "");
conferir("restaurar não mexe nos seletores nem na cópia salva", depois.cargo === "analista" && depois.mensagens !== salvo.mensagens);
await salvarRegra(banco, { ...dados, acao: "Regra nova" }, "1.17", salvo.ultimaAlteracao.em, autor);
conferir("cada salvamento vira o novo padrão", restaurarSalvo(editado, await noPainel()).acao === "Regra nova");
}

// ---------------------------------------------------------------------------- vários cards na mesma etapa
{
const { novoCard, rotuloDoCard, montarPainel } = lib("etapas/regras");
const { salvarRegra, removerExcecao } = lib("server/etapas");
const { distribuir } = lib("kanban/pastas");
const banco = bancoFalso();
const salvos = () => [...banco.docs].filter(([, d]) => !d.removida).map(([id, d]) => ({ ...d, id }));
const base = regraPadrao("0.01");
const serra = { ...base, praca: "Serra", colaboradorNome: "Eliane Souza" };
const vilaVelha = { ...novoCard(base), praca: "Vila Velha", colaboradorNome: "Catharina Lima", acao: "Regra de Vila Velha", mensagens: { padrao: "Mensagem de Vila Velha" } };
conferir("card novo herda os textos e nasce sem praça, produto e pessoa", novoCard(serra).acao === serra.acao && !novoCard(serra).praca && !novoCard(serra).colaboradorNome && novoCard(serra).id.startsWith("0.01__"));
conferir("ids de cards novos não se repetem", novoCard(base).id !== novoCard(base).id);
conferir("card novo sem recorte é recusado como duplicado", (await salvarRegra(banco, novoCard(base), "0.01__igual", null, autor)).status === 409);
conferir("o principal pode virar Serra · Eliane", !(await salvarRegra(banco, serra, "0.01", null, autor)).erro);
conferir("segundo card da mesma etapa é criado", !(await salvarRegra(banco, vilaVelha, vilaVelha.id, null, autor)).erro && salvos().length === 2);
const repetido = await salvarRegra(banco, { ...vilaVelha, praca: "SERRA" }, "0.01__outro", null, autor);
conferir("mesma praça e produto na etapa não grava", repetido.status === 409 && repetido.erro.includes("Já existe um card") && salvos().length === 2);
const doPainel = montarPainel(salvos()).filter((r) => r.codigo === "0.01");
conferir("painel lista o principal primeiro e os demais", doPainel.length === 2 && doPainel[0].id === "0.01");
conferir("etiquetas diferenciam os cards", doPainel.map(rotuloDoCard).join(" | ") === "Serra · Eliane | Vila Velha · Catharina" && rotuloDoCard(base) === "Regra Geral");
const quem = (empreendimento, praca) => distribuir({ etapa: "0.01", empreendimento, praca }, salvos(), []);
conferir("pasta da Serra vai para a Eliane", quem("Vista dos Colibris", "").responsavel === "Eliane");
conferir("pasta de Vila Velha usa o card dela, com texto próprio", quem("Vista Araçás", "").responsavel === "Catharina" && quem("Vista Araçás", "").regra.mensagens.padrao === "Mensagem de Vila Velha");
conferir("sem card geral, outra praça cai no catálogo", quem("Morada Vitória", "").regra.acao === base.acao && quem("Morada Vitória", "").responsavel === "Catharina");
const exato = { ...novoCard(base), praca: "Serra", produto: "Vista dos Colibris", colaboradorNome: "Paula" };
await salvarRegra(banco, exato, exato.id, null, autor);
conferir("praça e produto vence só praça", quem("Vista dos Colibris", "").responsavel === "Paula" && quem("Vista Tropical", "").responsavel === "Eliane");
const geral = { ...novoCard(base), colaboradorNome: "Geraldo" };
conferir("com o principal recortado, um card Todas/Todos pode ser criado", !(await salvarRegra(banco, geral, geral.id, null, autor)).erro);
conferir("o card Todas/Todos é o fallback", quem("Morada Vitória", "").responsavel === "Geraldo");
conferir("o card principal não pode ser excluído", (await removerExcecao(banco, "0.01", autor)).status === 400);
}

// ---------------------------------------------------------------------------- ação a seguir
{
const { estadoDaMensagem, textoDaAcao } = lib("kanban/pastas");
const gravada = ["Oi, Catharina! Confere o DARF do Rodrigo no Portal."];
conferir("o parágrafo gravado aparece com o responsável atual", textoDaAcao(gravada, 1, "Eliane Souza", "RODRIGO ALVES", "1.17") === "Oi, Eliane! Confere o DARF do Rodrigo no Portal.");
conferir("saudação sem nome ganha o do responsável", textoDaAcao(["Oi! Confere o DARF."], 1, "Eliane", "Ana", "1.17") === "Oi, Eliane! Confere o DARF.");
const locais = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fabio", "Gina", "Hugo"].map((c) => textoDaAcao(undefined, 3, "Eliane", c, "0.01"));
conferir("sem IA, parágrafo amigável, sem fórmula antiga", locais.every((t) => t.startsWith("Oi, Eliane! ") && t.includes("3 itens") && !/Para destravar|mensagem abaixo|•|\n/.test(t)));
conferir("o texto local varia entre os cards", new Set(locais.map((t, i) => t.replace(["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fabio", "Gina", "Hugo"][i], "X"))).size > 1);
conferir("texto proibido gravado cai no local, e encerrada não cobra", textoDaAcao(["Para destravar a pasta:"], 0, "", "ana", "0.01").startsWith("Oi! ") && textoDaAcao(undefined, 2, "", "ana", "3.99").includes("sem cobrança"));
const p = { etapa: "0.01", observacao: "x", historicoImportacoes: [] };
const e = { documentos: ["a"], passos: [], modo: "padrao", falouPorTelefone: false };
const principal = regraPadrao("0.01");
conferir("estado muda quando a pasta passa a outro card", estadoDaMensagem(p, principal, e) !== estadoDaMensagem(p, { ...principal, id: "0.01__x" }, e));
const cartao = fs.readFileSync(path.join(raiz, "src/components/kanban/CartaoPasta.tsx"), "utf8");
conferir("tela e servidor calculam o estado pela mesma função", [cartao, fs.readFileSync(path.join(raiz, "src/lib/server/iaCards.ts"), "utf8")].every((t) => t.includes("estadoDaMensagem(pasta, regra") && !t.includes("estadoDoPrompt")));
conferir("card sem os blocos antigos", cartao.includes("Ação a seguir") && !/O que fazer agora|Preparado pela IA|<b>Observação:/.test(cartao));
}

// ---------------------------------------------------------------------------- dias úteis
const { somarDiasUteis, diasUteisEntre } = lib("kanban/diasUteis");
conferir("sexta + 1 dia útil = segunda, na mesma hora", somarDiasUteis("2026-12-11T13:00:00.000Z", 1) === "2026-12-14T13:00:00.000Z");
conferir("iniciado no sábado, o fim de semana não conta", somarDiasUteis("2026-12-12T13:00:00.000Z", 2) === "2026-12-15T13:00:00.000Z");
conferir("o dia vale pelo calendário de São Paulo", somarDiasUteis("2026-12-12T02:00:00.000Z", 1) === "2026-12-15T02:00:00.000Z");
conferir("contagem ignora sábado e domingo", diasUteisEntre("2026-12-11T15:00:00.000Z", new Date("2026-12-13T15:00:00.000Z")) === 0 && diasUteisEntre("2026-12-11T15:00:00.000Z", new Date("2026-12-14T12:00:00.000Z")) === 1 && diasUteisEntre("2026-12-04T15:00:00.000Z", new Date("2026-12-11T15:00:00.000Z")) === 5);
const sla = (hoje) => alertasDaPasta(card({ etapa: "0.07", etapaDesde: "2026-12-04T15:00:00.000Z" }), PARAMETROS_PADRAO, new Date(hoje)).some((a) => a.id === "sla");
conferir("SLA da etapa vence em dias úteis", !sla("2026-12-11T15:00:00.000Z") && !sla("2026-12-13T15:00:00.000Z") && sla("2026-12-14T15:00:00.000Z"));

// ---------------------------------------------------------------------------- excluir lote com cards anotados
const { conferirExclusao } = lib("server/pastas");
const sel = bancoDaFila();
const de = (l) => sel.docs.get(`pastas_operacionais/${idDaPasta(l)}`);
const velha = { ...base, cliente: "Anotada Antiga", etapa: "2.05", observacao: "Antes", motivo: "", dataEtapa: null };
const soDoLote = { ...velha, cliente: "Anotada Nova" };
const apagar = { ...velha, cliente: "Anotada Apagar" };
const corrida = { ...velha, cliente: "Anotada Corrida" };
const s1 = await importarPastas(sel, [velha], "s1.xlsx", autor, "2026-12-01T12:00:00.000Z");
const s2 = await importarPastas(sel, [{ ...velha, etapa: "3.07", observacao: "Depois" }, soDoLote, apagar, corrida], "s2.xlsx", autor, "2026-12-02T12:00:00.000Z");
for (const l of [velha, soDoLote, apagar, corrida]) await adicionarNota(sel, idDaPasta(l), "nota de " + l.cliente, autor, "2026-12-02T13:00:00.000Z");
await colocarEmAguardando(sel, idDaPasta(velha), "", autor, "2026-12-02T14:00:00.000Z");
await colocarEmAguardando(sel, idDaPasta(soDoLote), "", autor, "2026-12-02T14:00:00.000Z");
const notasAntes = JSON.stringify(de(velha).notasOperacionais);
const conferidas = await conferirExclusao(sel, s2.importId);
conferir("conferência lista os cards com nota e para onde voltam", conferidas.length === 4 && conferidas.find((x) => x.id === idDaPasta(velha)).etapaRestaurada === "2.05" && conferidas.find((x) => x.id === idDaPasta(soDoLote)).etapaRestaurada === null);
await adicionarNota(sel, idDaPasta(corrida), "escrita depois da conferência", autor);
const vistas = (l) => ({ id: idDaPasta(l), notas: 1 });
const r = await excluirLote(sel, s2.importId, autor, [vistas(apagar), vistas(corrida)]);
conferir("só o card marcado é apagado", r.removidas === 1 && !de(apagar) && !!de(soDoLote) && r.preservadas === 2 && r.restauradas === 1);
conferir("nota escrita depois da conferência protege o card", r.protegidas === 1 && de(corrida).notasOperacionais.length === 2);
conferir("restaura a planilha e deixa as notas idênticas", de(velha).etapa === "2.05" && de(velha).observacao === "Antes" && JSON.stringify(de(velha).notasOperacionais) === notasAntes && de(velha).historicoImportacoes.at(-1).importId === s1.importId);
const voltas = [...sel.docs.values()].filter((e) => e.tipoEvento === "RETORNO_FILA_ATIVA");
conferir("quem estava aguardando volta à fila, com o motivo no log", r.retornadas === 2 && [velha, soDoLote].every((l) => de(l).statusOperacional === "ATIVO" && de(l).retornoMotivo === "LOTE_EXCLUIDO" && !de(l).aguardandoPrazoEm) && voltas.length === 2 && voltas.every((e) => e.detalhes.motivo === "LOTE_EXCLUIDO" && e.autorUid === autor.uid));

// ---------------------------------------------------------------------------- itens do card e exigências
const { exigenciasDaObservacao } = lib("kanban/exigencias");
const { adicionarItem, removerItem } = lib("server/pastas");
const semDocs = { pendentes: [], concluidos: [] };
const crm = exigenciasDaObservacao(["27/11 - Fluxo não aprovado. Favor reajustar o fluxo no simulador. Unidade ficará reservada só pra hoje. Incluso anexo: simulacao.pdf"], semDocs).itens;
conferir("resumo pega o pedido e descarta o registro interno", crm.join("|") === "Fluxo não aprovado|Favor reajustar o fluxo no simulador");
conferir("registro interno e valores não viram pedido", !exigenciasDaObservacao(["26/11 - boleto e confissão de dívida enviados. Corretor ciente da pendência. Comissão só será liberada depois. Proposta: 123"], semDocs).itens.length);
const numerado = exigenciasDaObservacao(["1. APRESENTAR CTPS 2. APRESENTAR EXTRATO DE FGTS ATUALIZADO"], { pendentes: ["Carteira de Trabalho", "Extrato de FGTS"], concluidos: [] });
conferir("lista numerada vira um tópico por item, sem repetir o checklist", numerado.itens.join("|") === "Apresentar CTPS|Apresentar extrato de FGTS atualizado" && numerado.cobertos.length === 2);
conferir("pedido já marcado no checklist sai", !exigenciasDaObservacao(["Apresentar extrato de FGTS"], { pendentes: [], concluidos: ["Extrato de FGTS"] }).itens.length);

const ajuste = card({ etapa: "3.07", observacao: "Favor ajustar a parcela do sinal. Incluso anexo: fluxo.png", historicoImportacoes: [] });
const regra307 = regraPadrao("3.07");
const msg307 = mensagemDaPasta(regra307, ajuste, { modo: "ajuste" });
conferir("3.07 troca a frase genérica pela exigência", msg307.includes("precisamos ajustar o seguinte:\n\n• Favor ajustar a parcela do sinal\n\nConsegue alinhar") && !msg307.includes("ajuste necessário") && !msg307.includes("Observação:") && !msg307.includes("anexo"));
conferir("3.07 sem pedido na observação mantém a frase", mensagemDaPasta(regra307, { ...ajuste, observacao: "Segue para análise" }, { modo: "ajuste" }).includes("ajuste necessário"));
conferir("3.07 lançamento não lista pendência", !mensagemDaPasta(regra307, ajuste, { modo: "lancamento" }).includes("•"));
conferir("carta de concessão é lida; carta na manga não", documentosDaObservacao(["Apresentar carta de concessão do INSS. Carta na manga do corretor"]).join("|") === "Carta de concessão do INSS");
conferir("fora das etapas com lista básica, o básico pedido agora aparece", documentosDaPasta(card({ etapa: "3.07", observacao: "Apresentar comprovante de renda", historicoImportacoes: [] })).some((d) => /renda/i.test(d.texto)));

const itens = bancoDaFila();
const alvo = { ...base, cliente: "Com Item", etapa: "1.17", observacao: "", motivo: "", dataEtapa: null };
await importarPastas(itens, [alvo], "i1.xlsx", autor, "2026-12-01T12:00:00.000Z");
const gravada = () => itens.docs.get(`pastas_operacionais/${idDaPasta(alvo)}`);
conferir("item manual entra só no card", (await adicionarItem(itens, idDaPasta(alvo), "DARF de outubro", autor)) === "ok" && documentosDaPasta(gravada()).some((d) => d.manual && d.texto === "DARF de outubro"));
conferir("item repetido é recusado", (await adicionarItem(itens, idDaPasta(alvo), "darf outubro", autor)) === "repetido" && (await adicionarItem(itens, idDaPasta(alvo), "Extrato de FGTS", autor)) === "repetido");
const idItem = gravada().documentosEspecificos[0].id;
await marcarDocumento(itens, idDaPasta(alvo), idItem, true, autor);
await importarPastas(itens, [{ ...alvo, observacao: "Novo texto" }], "i2.xlsx", autor, "2026-12-02T12:00:00.000Z");
conferir("importar de novo preserva item e marcação", gravada().documentosEspecificos.length === 1 && gravada().checklist.documentos.includes(idItem));
conferir("item manual entra na mensagem quando pendente", mensagemDaPasta(regraPadrao("1.17"), { ...gravada(), checklist: {} }).includes("• DARF de outubro"));
conferir("retirar item", (await removerItem(itens, idDaPasta(alvo), idItem, autor)) && !gravada().documentosEspecificos.length && !(await removerItem(itens, idDaPasta(alvo), "renda", autor)));

// ---------------------------------------------------------------------------- IA na importação: só com novidade
const { decidirIA, hashConteudo } = lib("kanban/iaCard");
const { processarFila, gerarParaCard, carregarContexto } = lib("server/iaCards");
const linhaIA = { etapa: "1.17", observacao: "Apresentar DARF", motivo: "" };
const jaFeito = { ...linhaIA, iaMeta: { hash: hashConteudo(linhaIA) } };
conferir("card novo vai para a IA", decidirIA(null, linhaIA) === "processar");
conferir("card repetido não gasta chamada", decidirIA(jaFeito, { ...linhaIA, observacao: "Apresentar  DARF " }) === "repetido" && decidirIA(linhaIA, linhaIA) === "repetido");
conferir("mudança e retorno de etapa vão para a IA", decidirIA(jaFeito, { ...linhaIA, etapa: "0.07" }) === "processar" && decidirIA({ ...linhaIA, etapa: "0.07" }, linhaIA) === "processar");
conferir("observação ou motivo novos vão para a IA", decidirIA(jaFeito, { ...linhaIA, observacao: "Outra" }) === "processar" && decidirIA(jaFeito, { ...linhaIA, motivo: "Renda" }) === "processar");
conferir("parado em Aguardando e etapa encerrada ficam de fora", decidirIA(jaFeito, linhaIA, true) === "aguardando" && decidirIA(null, { ...linhaIA, etapa: "3.99" }) === "encerrada");
conferir("falha anterior é tentada de novo", decidirIA({ ...linhaIA, iaFalhou: hashConteudo(linhaIA) }, linhaIA) === "processar");

const comIA = bancoDaFila();
const um = { ...base, cliente: "Ia Um", etapa: "1.17", observacao: "Apresentar DARF", motivo: "", dataEtapa: null };
const dois = { ...um, cliente: "Ia Dois", observacao: "" };
const encerrada = { ...um, cliente: "Ia Fim", etapa: "3.99" };
const cardIA = (l) => comIA.docs.get(`pastas_operacionais/${idDaPasta(l)}`);
const importarIA = async (linhas, dia) => (await importarPastas(comIA, linhas, `ia${dia}.xlsx`, autor, `2026-12-0${dia}T12:00:00.000Z`)).pendentesIA;
let chamadas = 0;
const falsa = async (p, regra, falou, reserva) => {
  chamadas++;
  return { ...reserva, mensagem: "Mensagem para " + p.cliente, origem: "ia", documentos: ["Carta de Concessão", "Extrato de FGTS"], orientacao: ["Conferir a DARF."] };
};
const fila1 = await importarIA([um, dois, encerrada], 1);
conferir("importação marca só quem está na fila ativa", fila1.length === 2 && !!cardIA(um).iaPendente && !cardIA(encerrada).iaPendente);
const preparo1 = await processarFila(comIA, fila1, falsa);
const feito = cardIA(um);
conferir("card processado chega pronto", preparo1.preparadas === 2 && !feito.mensagemSugeridaIA && !!feito.iaMeta && feito.orientacaoIA[0] === "Conferir a DARF." && !feito.iaPendente);
conferir("item específico entra só no card, sem repetir o padrão da etapa", feito.documentosEspecificos.map((i) => i.texto).join() === "Carta de Concessão" && documentosDaPasta(feito).filter((d) => /fgts/i.test(d.texto)).length === 1);
const idCarta = feito.documentosEspecificos[0].id;
await marcarDocumento(comIA, idDaPasta(um), idCarta, true, autor);
const fila2 = await importarIA([um, dois], 2);
conferir("planilha repetida não chama a IA e preserva o card", fila2.length === 0 && cardIA(um).mensagemSugeridaIA === feito.mensagemSugeridaIA && cardIA(um).checklist.documentos.includes(idCarta) && cardIA(um).historicoImportacoes.length === 2);
await colocarEmAguardando(comIA, idDaPasta(um), "", autor, "2026-12-02T14:00:00.000Z");
conferir("aguardando sem novidade não chama a IA", (await importarIA([um], 3)).length === 0);
const fila4 = await importarIA([{ ...um, etapa: "0.07" }], 4);
conferir("retorno com etapa nova vai para a IA", fila4.length === 1 && cardIA(um).statusOperacional === "ATIVO");

const contextoIA = await carregarContexto(comIA);
chamadas = 0;
const lerDois = () => ({ ...cardIA(dois), id: idDaPasta(dois) });
// A primeira mensagem nasce no clique; só a partir dela há o que reaproveitar.
await gerarParaCard(comIA, lerDois(), contextoIA, {}, falsa);
chamadas = 0;
const igual = await gerarParaCard(comIA, lerDois(), contextoIA, {}, falsa);
conferir("gerar sem mudança reaproveita sem chamar a IA", igual.reutilizada && chamadas === 0);
await gerarParaCard(comIA, lerDois(), contextoIA, { forcar: true }, falsa);
await adicionarNota(comIA, idDaPasta(dois), "Cliente envia sexta", autor);
await gerarParaCard(comIA, lerDois(), contextoIA, {}, falsa);
conferir("forçar ou anotar algo gera de novo", chamadas === 2);

const caida = async (p, regra, falou, reserva) => ({ ...reserva, origem: "regras" });
const tres = { ...um, cliente: "Ia Tres" };
const fila5 = await importarIA([tres], 5);
for (let i = 0; i < 3; i++) await processarFila(comIA, fila5, caida);
conferir("IA fora do ar não trava: após 3 falhas fica com as regras", !cardIA(tres).iaPendente && cardIA(tres).iaFalhou && !cardIA(tres).mensagemSugeridaIA && (await importarIA([tres], 6)).length === 1);
const cheia = await processarFila(comIA, [idDaPasta(tres)], async (p, r, f, reserva) => ({ ...reserva, origem: "regras", limite: true }));
conferir("limite de chamadas mantém o card na fila sem contar tentativa", cheia.limite && cheia.repetir.length === 1 && cardIA(tres).iaPendente.tentativas === 0);

const lote7 = await importarPastas(comIA, [{ ...dois, observacao: "Apresentar certidão negativa" }], "ia7.xlsx", autor, "2026-12-07T12:00:00.000Z");
await processarFila(comIA, lote7.pendentesIA, async (p, r, f, reserva) => ({ ...reserva, mensagem: "nova", origem: "ia", documentos: ["Laudo médico"] }));
await excluirLote(comIA, lote7.importId, autor);
conferir("excluir a planilha retira os itens que a IA criou por causa dela", !documentosDaPasta(cardIA(dois)).some((d) => d.texto === "Laudo médico"));

// ---------------------------------------------------------------------------- quem apaga card com nota
// A rota de verdade, com o login e o banco trocados.
const bancoRota = bancoDaFila();
let logado;
const trocar = (nome, exports) => cache.set(path.join(raiz, "src/lib", `${nome}.ts`), { exports });
trocar("server/kanban", { autorizarKanban: async () => ({ uid: "u", nome: "U", perfil: logado }) });
trocar("firebase/admin", { getAdminDb: () => bancoRota });
const { DELETE } = carregar(path.join(raiz, "src/app/api/kanban/lotes/[id]/route.ts"));
const anotada = { ...base, cliente: "Rota Anotada", etapa: "2.05", observacao: "x", motivo: "", dataEtapa: null };
const idAnotada = idDaPasta(anotada);
const apagarPelaRota = async (perfil, excluir) => {
  logado = perfil;
  bancoRota.docs.clear();
  const { importId } = await importarPastas(bancoRota, [anotada], "rota.xlsx", autor, "2026-12-08T12:00:00.000Z");
  await adicionarNota(bancoRota, idAnotada, "não apagar", autor);
  const res = await DELETE({ json: async () => (excluir ? { excluir } : null) }, { params: { id: importId } });
  return { status: res.status, ficou: bancoRota.docs.has(`pastas_operacionais/${idAnotada}`), lote: bancoRota.docs.has(`lotes_importacao/${importId}`) };
};
const marcada = [{ id: idAnotada, notas: 1 }];
const infoReal = console.info;
console.info = () => {};
for (const cargo of ["dono", "administrador"]) {
  const r = await apagarPelaRota({ cargo, role: "gerencia" }, marcada);
  conferir(`${cargo} apaga o card com nota que marcou`, r.status === 200 && !r.ficou);
}
for (const perfil of [{ cargo: "analista_credito", role: "analista" }, { cargo: "assistente_credito", role: "assistente" }, { cargo: "diretor_credito", role: "gerencia" }, { role: "gerencia" }]) {
  const r = await apagarPelaRota(perfil, marcada);
  conferir(`${perfil.cargo ?? "sem cargo"} recebe 403 e nada é excluído`, r.status === 403 && r.ficou && r.lote);
}
const torta = await apagarPelaRota({ cargo: "analista_credito", role: "analista" }, [{ id: idAnotada }]);
conferir("pedido de exclusão fora do formato também é recusado", torta.status === 403 && torta.ficou);
const semMarcar = await apagarPelaRota({ cargo: "analista_credito", role: "analista" });
conferir("analista desfaz o lote e o card com nota fica", semMarcar.status === 200 && semMarcar.ficou && !semMarcar.lote);
console.info = infoReal;

// ---------------------------------------------------------------------------- regra do gestor e momento do cliente
{
const { situacaoDaEntrada } = lib("kanban/iaCard");
const { lerDadosRegra } = lib("etapas/regras");
const h = (dia, etapa, observacao = "") => ({ dataHora: `2026-12-0${dia}T12:00:00.000Z`, nomeArquivo: "x", etapa, observacao });
const sit = (etapa, hist, notas) => situacaoDaEntrada({ etapa, historicoImportacoes: hist, notasOperacionais: notas }).tipo;
conferir("primeira vez é entrada nova, mesmo reimportada igual", sit("0.01", [h(1, "0.01")]) === "entrada_nova" && sit("0.01", [h(1, "0.01"), h(2, "0.01")]) === "entrada_nova");
conferir("observação nova ou nota: já em andamento", sit("0.01", [h(1, "0.01"), h(2, "0.01", "Falta RG")]) === "em_andamento" && sit("0.01", [h(1, "0.01")], [{}]) === "em_andamento");
conferir("voltar a uma etapa ou a uma anterior é retorno", sit("1.17", [h(1, "1.17"), h(2, "0.99"), h(3, "1.17")]) === "retornou" && sit("1.17", [h(1, "3.07"), h(2, "1.17")]) === "retornou" && sit("0.99", [h(1, "0.01"), h(2, "0.99")]) === "avancou");

const antiga = { codigo: "1.17", cargo: "analista", acao: "Cobrar", mensagens: { padrao: "Olá!" } };
conferir("regra antiga, sem o campo, continua válida", lerDadosRegra(antiga).acao === "Cobrar" && lerDadosRegra(antiga).sugestaoIA === "" && lerDadosRegra({ ...antiga, sugestaoIA: " • x " }).sugestaoIA === "• x");

const fetchAntes = globalThis.fetch;
const erroAntes = console.error;
let corpo;
const devolver = (saida, status = 200) => (globalThis.fetch = async (_u, o) => {
  corpo = JSON.parse(o.body);
  return { ok: status === 200, status, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(saida) }] } }] }) };
});
process.env.GEMINI_API_KEY = "chave-de-teste";
console.error = () => {};

devolver({ abertura: "Olá! x", topicos: [{ id: "D1", texto: "DARF" }], fechamento: "Consegue enviar?" });
const voltou = card({ etapa: "1.17", observacao: "Apresentar DARF", motivo: "", historicoImportacoes: [h(1, "1.17"), h(2, "0.99"), h(3, "1.17", "Apresentar DARF")] });
const msg = await gerarComIA(voltou, { ...regraPadrao("1.17"), acao: "Regra escrita pelo gestor" }, false, { mensagem: "reserva", resumo: [] });
const dados = JSON.parse(corpo.contents[0].parts[0].text);
conferir("o card envia regra do gestor, histórico e que a pasta voltou", dados.regraDaEtapa === "Regra escrita pelo gestor" && dados.situacaoDaEntrada.tipo === "retornou" && dados.situacaoDaEntrada.trajetoria.length === 3 && dados.historico.length === 3 && corpo.systemInstruction.parts[0].text.includes("MOMENTO ATUAL"));
conferir("retorno não usa a abertura de primeira entrada", msg.origem === "ia" && !msg.mensagem.includes("Conferimos o cadastro"));
const tres = { checklist: { documentos: { pendentes: ["DARF", "Extrato de FGTS", "Carteira de Trabalho"], concluidos: [] }, passos: { pendentes: [], concluidos: [] } } };
const focada = await gerarComIA(voltou, regraPadrao("1.17"), false, { mensagem: "reserva", resumo: [] }, tres);
conferir("no retorno com motivo, o resto do checklist não é cobrado de novo", focada.mensagem.includes("• DARF") && !focada.mensagem.includes("FGTS") && !focada.mensagem.includes("Carteira"));
const semMotivo = await gerarComIA({ ...voltou, observacao: "" }, regraPadrao("1.17"), false, { mensagem: "reserva", resumo: [] }, tres);
conferir("retorno sem motivo registrado mantém o checklist", semMotivo.mensagem.includes("Extrato de FGTS") && semMotivo.mensagem.includes("Carteira de Trabalho"));
console.error = erroAntes;
globalThis.fetch = fetchAntes;
delete process.env.GEMINI_API_KEY;

const volta = bancoDaFila();
const linha = { ...base, cliente: "Vai e Volta", etapa: "1.17", observacao: "Apresentar DARF", motivo: "", dataEtapa: null };
const lido = () => volta.docs.get(`pastas_operacionais/${idDaPasta(linha)}`);
await importarPastas(volta, [linha], "v1.xlsx", autor, "2026-12-01T12:00:00.000Z");
await processarFila(volta, [idDaPasta(linha)], async (p, rg, f, reserva) => ({ ...reserva, mensagem: "antiga", origem: "ia" }));
await importarPastas(volta, [{ ...linha, etapa: "3.99" }], "v2.xlsx", autor, "2026-12-02T12:00:00.000Z");
const v3 = await importarPastas(volta, [linha], "v3.xlsx", autor, "2026-12-03T12:00:00.000Z");
let chamou = 0;
await processarFila(volta, v3.pendentesIA, async (p, rg, f, reserva) => (chamou++, { ...reserva, mensagem: "nova", origem: "ia" }));
conferir("voltar com o mesmo texto gera de novo, sem a mensagem antiga", v3.pendentesIA.length === 1 && chamou === 1 && !lido().mensagemSugeridaIA && !!lido().iaMeta);
}

// ---------------------------------------------------------------------------- feriados
{
const { FERIADOS_PADRAO, datasDosFeriados, lerFeriado } = lib("kanban/feriados");
const feriados = datasDosFeriados(FERIADOS_PADRAO);
const em = (d) => `${d}T15:00:00.000Z`;
const soma = (d, n) => somarDiasUteis(em(d), n, feriados).slice(0, 10);
const conta = (a, b) => diasUteisEntre(em(a), new Date(em(b)), feriados);
conferir("lista base: Penha e Sexta-feira Santa de 2026 e 2027, sem data repetida", ["2026-04-03", "2026-04-13", "2027-03-26", "2027-04-05"].every((d) => feriados.has(d)) && feriados.size === FERIADOS_PADRAO.length);
conferir("feriado isolado é pulado (Tiradentes, terça)", soma("2026-04-20", 1) === "2026-04-22" && conta("2026-04-20", "2026-04-22") === 1);
conferir("feriado emendado com o fim de semana (Sexta-feira Santa)", soma("2026-04-02", 1) === "2026-04-06" && conta("2026-04-02", "2026-04-06") === 1);
conferir("virada de mês com feriado (1º de maio)", soma("2026-04-30", 2) === "2026-05-05" && conta("2026-04-30", "2026-05-05") === 2);
conferir("virada de ano com feriado (1º de janeiro)", soma("2026-12-31", 1) === "2027-01-04" && conta("2026-12-30", "2027-01-05") === 3);
conferir("SLA não vence no feriado", !alertasDaPasta(card({ etapa: "0.07", etapaDesde: em("2026-04-13") }), PARAMETROS_PADRAO, new Date(em("2026-04-21")), feriados).some((a) => a.id === "sla") && alertasDaPasta(card({ etapa: "0.07", etapaDesde: em("2026-04-13") }), PARAMETROS_PADRAO, new Date(em("2026-04-21"))).some((a) => a.id === "sla"));
conferir("data impossível ou sem nome é recusada", !lerFeriado({ data: "2026-02-30", nome: "x" }) && !lerFeriado({ data: "2026-03-02", nome: " " }) && lerFeriado({ data: "2026-09-08", nome: " Vitória " }).nome === "Vitória");

const { lerFeriados, adicionarFeriado, removerFeriado } = lib("server/feriados");
const { etapaDoCatalogo } = lib("etapas/catalogo");
const bf = bancoDaFila();
conferir("primeira leitura grava a lista base", (await lerFeriados(bf)).length === FERIADOS_PADRAO.length && bf.docs.has("configuracoes_feriados/lista"));
await adicionarFeriado(bf, { data: "2026-04-22", nome: "Ponto facultativo" }, "Dono");
conferir("data repetida não entra duas vezes", (await adicionarFeriado(bf, { data: "2026-04-22", nome: "De novo" }, "Dono")) === null);
await importarPastas(bf, [{ ...base, cliente: "Espera Feriado", etapa: "0.07", dataEtapa: null }], "f.xlsx", autor, em("2026-04-20"));
const idFeriado = idDaPasta({ ...base, cliente: "Espera Feriado" });
await colocarEmAguardando(bf, idFeriado, "", autor, em("2026-04-20"));
const gravadaEspera = () => bf.docs.get(`pastas_operacionais/${idFeriado}`).aguardandoPrazoEm;
const prazo = gravadaEspera();
conferir("o prazo de Aguardando pula feriados do banco", prazo === somarDiasUteis(em("2026-04-20"), etapaDoCatalogo("0.07").slaDias, datasDosFeriados(await lerFeriados(bf))) && prazo !== somarDiasUteis(em("2026-04-20"), etapaDoCatalogo("0.07").slaDias));
await removerFeriado(bf, "2026-04-22", "Dono");
conferir("mudar a lista não altera o prazo já gravado", gravadaEspera() === prazo);
for (const f of await lerFeriados(bf)) await removerFeriado(bf, f.data, "Dono");
conferir("lista esvaziada não volta sozinha", (await lerFeriados(bf)).length === 0);

// Escopo por praça. 08/09/2026 é terça: feriado só em Vitória nesta lista.
const { municipioDaPraca, MUNICIPIOS } = lib("pracas");
const escopo = [...FERIADOS_PADRAO, { data: "2026-09-08", nome: "Vitória", abrangencia: "Vitória" }];
const de = (praca) => datasDosFeriados(escopo, praca);
const prazoEm = (praca) => prazoDeEspera("0.07", em("2026-09-04"), de(praca)).prazoEm;
const semMunicipal = prazoDeEspera("0.07", em("2026-09-04"), datasDosFeriados(FERIADOS_PADRAO)).prazoEm;
conferir("feriado de Vitória adia o prazo de Vitória (e de Jardim Camburi)", prazoEm("Vitória") > semMunicipal && prazoEm("VITORIA") === prazoEm("Vitória") && prazoEm("Jardim Camburi") === prazoEm("Vitória"));
conferir("e não adia o da Serra, o de Vila Velha nem o de pasta sem praça", ["Serra", "Vila Velha", "", "Cariacica"].every((p) => prazoEm(p) === semMunicipal));
const venceu = (praca) => {
  const { slaDias } = etapaDoCatalogo("0.07");
  const limite = somarDiasUteis(em("2026-09-04"), slaDias + 1, datasDosFeriados(FERIADOS_PADRAO));
  return alertasDaPasta(card({ etapa: "0.07", etapaDesde: em("2026-09-04") }), PARAMETROS_PADRAO, new Date(limite), de(praca)).some((a) => a.id === "sla");
};
conferir("SLA: no mesmo dia vence na Serra e em Vila Velha, não em Vitória", venceu("Serra") && venceu("Vila Velha") && venceu("") && !venceu("Vitória"));
conferir("feriado de TODAS continua valendo em todas as praças", [...MUNICIPIOS, "Jardim Camburi", ""].every((p) => de(p).has("2026-09-07")));
conferir("registro antigo sem abrangência vale para todas", datasDosFeriados([{ data: "2026-09-09", nome: "Antigo" }], "Serra").has("2026-09-09"));
conferir("opções de abrangência são os municípios oficiais", MUNICIPIOS.join() === "Serra,Vila Velha,Vitória" && municipioDaPraca("vila velha") === "Vila Velha");
conferir("abrangência é normalizada e a desconhecida é recusada", lerFeriado({ data: "2026-09-08", nome: "x", abrangencia: "vitoria" }).abrangencia === "Vitória" && lerFeriado({ data: "2026-09-08", nome: "x" }).abrangencia === "TODAS" && !lerFeriado({ data: "2026-09-08", nome: "x", abrangencia: "Cariacica" }));

const bp = bancoDaFila();
bp.docs.set("configuracoes_feriados/lista", { feriados: [{ data: "2026-09-07", nome: "Independência" }] });
conferir("o que já está no banco sem o campo é lido como TODAS", (await lerFeriados(bp))[0].abrangencia === "TODAS" && (await adicionarFeriado(bp, { data: "2026-09-07", nome: "x", abrangencia: "TODAS" }, "Dono")) === null);
await adicionarFeriado(bp, { data: "2026-09-08", nome: "Vitória", abrangencia: "Vitória" }, "Dono");
conferir("a mesma data entra em outra praça", (await adicionarFeriado(bp, { data: "2026-09-08", nome: "Serra", abrangencia: "Serra" }, "Dono"))?.length === 3);
await removerFeriado(bp, "2026-09-08", "Dono", "Serra");
conferir("remover uma praça não remove a outra", (await lerFeriados(bp)).map((x) => x.abrangencia).join() === "TODAS,Vitória");

const esperaNa = async (praca) => {
  const linha = { ...base, cliente: `Espera ${praca || "sem praça"}`, empreendimento: "Produto sem praça fixa", praca, etapa: "0.07", dataEtapa: null };
  await importarPastas(bp, [linha], "p.xlsx", autor, em("2026-09-04"));
  await colocarEmAguardando(bp, idDaPasta(linha), "", autor, em("2026-09-04"));
  return bp.docs.get(`pastas_operacionais/${idDaPasta(linha)}`).aguardandoPrazoEm;
};
const [emVitoria, naSerra, semPraca] = [await esperaNa("Vitória"), await esperaNa("Serra"), await esperaNa("")];
conferir("Aguardando grava o prazo com o calendário da praça da pasta", emVitoria === prazoEm("Vitória") && naSerra === semMunicipal && semPraca === semMunicipal);

// A rota de verdade: só Dono e Administrador.
trocar("server/autenticar", { autenticar: async () => ({ uid: "u", nome: "U", perfil: logado }) });
const rotaFeriados = carregar(path.join(raiz, "src/app/api/admin/feriados/route.ts"));
const pedir = async (metodo, perfil, corpo) => {
  logado = perfil;
  return (await rotaFeriados[metodo]({ json: async () => corpo })).status;
};
bancoRota.docs.clear();
const novo = { data: "2026-09-08", nome: "Vitória" };
conferir("diretor não vê nem altera feriados", (await pedir("GET", { cargo: "diretor_vendas" })) === 403 && (await pedir("POST", { cargo: "diretor_vendas" }, novo)) === 403 && (await pedir("DELETE", { cargo: "analista_credito" }, novo)) === 403 && bancoRota.docs.size === 0);
conferir("administrador adiciona e remove", (await pedir("POST", { cargo: "administrador" }, novo)) === 200 && (await pedir("POST", { cargo: "dono" }, novo)) === 409 && (await pedir("DELETE", { cargo: "dono" }, novo)) === 200);
}

// ------------------------------------------------------- mensagem ao corretor só a pedido
{
const { processarFila, gerarParaCard, carregarContexto } = lib("server/iaCards");
const { importarPastas, idDaPasta } = lib("server/pastas");
const { gerarComIA } = lib("server/ia");
const { mensagemDaPasta } = lib("kanban/pastas");
const { RODAPE_CADASTRO_INICIAL, RODAPE_ANDAMENTO, semRodape, comRodape } = lib("etapas/mensagens");
const { regraPadrao } = lib("etapas/regras");
const gestor = { uid: "g", nome: "Gestor" };
const fetchAntes = globalThis.fetch;
let corpo;
let saida;
globalThis.fetch = async (_u, o) => {
  corpo = JSON.parse(o.body);
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(saida) }] } }] }) };
};
process.env.GEMINI_API_KEY = "chave-de-teste";

const db = bancoDaFila();
const linha = { ...base, cliente: "Sob Demanda", etapa: "0.01", observacao: "", motivo: "", dataEtapa: null };
const caminho = `pastas_operacionais/${idDaPasta(linha)}`;
const lido = () => ({ ...db.docs.get(caminho), id: idDaPasta(linha) });
const feito = await importarPastas(db, [linha], "s.xlsx", gestor, "2026-12-13T12:00:00.000Z");
saida = { orientacao: ["Oi, Paulo! Dá uma olhada no cadastro antes de falar com o corretor."], resumo: ["Pasta incluída."], documentos: [], abertura: "Olá! x", topicos: [], fechamento: "x?" };
await processarFila(db, feito.pendentesIA);
conferir("na importação o card ganha a Ação a seguir e nasce sem mensagem", !lido().mensagemSugeridaIA && lido().orientacaoIA.length === 1 && !!lido().iaMeta && !lido().iaPendente);
conferir("o pedido da importação manda não escrever mensagem", corpo.systemInstruction.parts[0].text.includes("NÃO escreva mensagem ao corretor"));

const contexto = await carregarContexto(db);
saida = {
  abertura: "Olá! Identificamos o cadastro de Sob Demanda no Portal de Repasse e iniciamos a conferência dos documentos básicos. Ainda faltam alguns documentos.",
  topicos: [{ id: "D1", texto: "Ficha da Morar" }],
  fechamento: "Anexe no Portal e vire a pasta para 0.99, por favor.",
  orientacao: ["Oi! Confere e cobra o que falta."],
  resumo: ["x"],
};
const todos = documentosDaPasta(lido()).map((d) => d.texto);
const marcado = todos[1];
const gerada = await gerarParaCard(db, lido(), contexto, { tela: { documentos: { concluidos: [marcado] } } });
conferir("Gerar com IA monta a mensagem e grava no card", gerada.origem === "ia" && lido().mensagemSugeridaIA === gerada.mensagem && !corpo.systemInstruction.parts[0].text.includes("PREPARO DO CARD"));
const m = gerada.mensagem;
conferir("cobra só o que está desmarcado", !m.includes("• " + marcado) && todos.filter((t) => t !== marcado).length === m.split("• ").length - 1);
conferir("abertura, transição, lista, pedido e rodapé, nessa ordem", m.indexOf("Identificamos o cadastro") < m.indexOf("Segue a lista dos itens pendentes:") && m.indexOf("Segue a lista") < m.indexOf("• ") && m.lastIndexOf("• ") < m.indexOf("vire a pasta") && m.endsWith(RODAPE_CADASTRO_INICIAL));
conferir("a transição não sai repetida", !m.includes("Ainda faltam alguns documentos.") && m.split(RODAPE_CADASTRO_INICIAL).length === 2);
saida = { abertura: "Olá! Documentos conferidos.", topicos: [], fechamento: "Vire a pasta para 0.99." };
const semFalta = await gerarParaCard(db, lido(), contexto, { forcar: true, tela: { documentos: { concluidos: todos } } });
conferir("tudo conferido na 0.01: sem lista, com o rodapé do cadastro", semFalta.mensagem.endsWith(RODAPE_CADASTRO_INICIAL) && !semFalta.mensagem.includes("•"));
// Retorno: voltou de 0.99 por um motivo específico.
const h = (dia, etapa, observacao = "") => ({ dataHora: `2026-12-0${dia}T12:00:00.000Z`, nomeArquivo: "x", etapa, observacao });
const retornou = { ...lido(), etapa: "0.07", observacao: "Comprovante de residência ilegível", historicoImportacoes: [h(1, "0.99"), h(2, "0.07", "Comprovante de residência ilegível")] };
saida = { abertura: "Olá! A pasta retornou. Esta é a lista básica para o cadastro inicial.", topicos: [{ id: "", texto: "Comprovante de residência legível" }], fechamento: "Envie o ajuste e vire a pasta para 0.99. Outros documentos complementares poderão ser solicitados." };
const ajuste = await gerarComIA(retornou, regraPadrao("0.07"), false, { mensagem: "reserva", resumo: [] });
conferir("antes da 2.00, o rodapé é o do cadastro inicial, uma vez só e no fim", ajuste.origem === "ia" && ajuste.mensagem.includes("• Comprovante de residência legível") && semRodape(ajuste.mensagem).endsWith("vire a pasta para 0.99.") && !/cadastro inicial|complementares/.test(semRodape(ajuste.mensagem)) && ajuste.mensagem.endsWith(RODAPE_CADASTRO_INICIAL));

// 2.05 com pendência na observação: básicos baixados, só a pendência fica em aberto.
const aprovada = { ...lido(), etapa: "2.05", observacao: "Crédito aprovado, pendência certidão de nascimento", motivo: "", checklist: {}, documentosEspecificos: [], documentosExtras: [], historicoImportacoes: [h(1, "0.01"), h(2, "2.05", "Crédito aprovado, pendência certidão de nascimento")] };
const { checklistDoCard } = lib("kanban/checklist");
const baixa = checklistDoCard(aprovada).documentos;
conferir("2.05: o checklist traz só a certidão de nascimento", baixa.pendentes.join("|") === "Certidão de nascimento" && baixa.concluidos.length === 0);
const fala205 = mensagemDaPasta(regraPadrao("2.05"), aprovada);
conferir("2.05: a mensagem mantém o corpo, cobra a pendência e leva o rodapé de andamento", fala205.includes("consta como aprovado") && fala205.includes("• Certidão de nascimento") && !fala205.includes("• Carteira de Trabalho") && fala205.endsWith(RODAPE_ANDAMENTO) && !fala205.includes("cadastro inicial"));
const limpa205 = { ...aprovada, observacao: "Crédito aprovado", historicoImportacoes: [h(2, "2.05", "Crédito aprovado")] };
conferir("2.05 sem pendência: nada em aberto e sem lista na mensagem", !checklistDoCard(limpa205).documentos.pendentes.length && !mensagemDaPasta(regraPadrao("2.05"), limpa205).includes("•"));
conferir("2.05: básico citado pelo apelido também é cobrado", checklistDoCard({ ...aprovada, observacao: "Aprovado. Falta RG" }).documentos.pendentes.join().includes("RG"));
saida = { abertura: "Olá! O crédito de Sob Demanda foi aprovado.", topicos: [{ id: "D1", texto: "Certidão de nascimento" }], fechamento: "Envie pelo Portal, por favor. Novas pendências poderão surgir." };
const ia205 = await gerarComIA(aprovada, regraPadrao("2.05"), false, { mensagem: "reserva", resumo: [] });
const pedido205 = JSON.parse(corpo.contents[0].parts[0].text);
conferir("2.05 na IA: só a pendência vai como pendente e o rodapé é o de andamento", pedido205.documentos.pendentes.map((d) => d.nome).join() === "Certidão de nascimento" && pedido205.documentosConferidos === false && ia205.mensagem.includes("• Certidão de nascimento") && ia205.mensagem.endsWith(RODAPE_ANDAMENTO) && ia205.mensagem.split(/novas pendências/i).length === 2);
conferir("o rodapé troca com a fase e não sai em etapa encerrada", comRodape(ia205.mensagem, "0.01").endsWith(RODAPE_CADASTRO_INICIAL) && !comRodape(ia205.mensagem, "0.01").includes(RODAPE_ANDAMENTO) && comRodape(ia205.mensagem, "9.09") === semRodape(ia205.mensagem));
saida = { abertura: "Olá! x", topicos: [{ id: "", texto: "Comprovante de residência legível" }], fechamento: "Envie e vire a pasta." };
const inicial = await gerarComIA({ ...retornou, etapa: "0.01" }, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] });
conferir("na 0.01 o rodapé é o do cadastro inicial", inicial.mensagem.endsWith(RODAPE_CADASTRO_INICIAL));
conferir("a mensagem das regras também leva o rodapé", mensagemDaPasta(regraPadrao("0.01"), lido(), { documentos: { pendentes: ["RG"], concluidos: [] } }).endsWith(RODAPE_CADASTRO_INICIAL));
globalThis.fetch = fetchAntes;
delete process.env.GEMINI_API_KEY;

conferir("o checklist não traz tarefas da equipe, em nenhuma etapa", ["0.01", "0.99", "3.07", "5.03"].every((etapa) => lib("kanban/checklist").checklistDoCard({ ...lido(), etapa }).passos.pendentes.length === 0));

// A tela de verdade, sem navegador.
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { CartaoPasta } = carregar(path.join(raiz, "src/components/kanban/CartaoPasta.tsx"));
const tela = (pasta, extra = {}) =>
  renderToStaticMarkup(createElement(CartaoPasta, { pasta, regra: regraPadrao("0.01"), praca: "Serra", responsavel: "Eliane", parametros: lib("parametros").PARAMETROS_PADRAO, feriados: new Set(), parametrosProntos: true, iaDisponivel: true, ...extra }));
const botao = (html, texto) => html.split("<button").find((b) => b.split("</button>")[0].includes(texto)).split(">")[0];
const semMensagem = { ...lido(), mensagemSugeridaIA: undefined };
const vazio = tela(semMensagem);
conferir("card em branco mostra o convite", vazio.includes("clique em &#x27;Gerar com IA&#x27; para montar a cobrança") && !vazio.includes("Olá!"));
conferir("Copiar Mensagem nasce desabilitado e claro", /\sdisabled=""/.test(botao(vazio, "Copiar Mensagem")) && botao(vazio, "Copiar Mensagem").includes("disabled:opacity-50"));
conferir("Gerar com IA é a ação principal enquanto está em branco", botao(vazio, "Gerar com IA").includes("bg-morar-primary") && !botao(vazio, "Copiar Mensagem").includes(" bg-morar-primary"));
conferir("o card mostra só documentos e o item avulso", !/Conferir cadastro no Portal|Conferir os documentos anexados|cobrar virada/.test(vazio) && vazio.includes("Item só deste card") && vazio.includes(`Checklist (0/${todos.length})`));
conferir("Concluir ação usa o tom suave", botao(vazio, "Concluir ação").includes("bg-morar-tint") && !botao(vazio, "Concluir ação").includes("btn-primary"));
const cheio = tela({ ...lido(), mensagemSugeridaIA: "Olá! Mensagem pronta." });
conferir("com mensagem, Mensagem Enviada é o destaque e Copiar fica habilitado", cheio.includes("Olá! Mensagem pronta.") && !/\sdisabled=""/.test(botao(cheio, "Copiar Mensagem")) && !/\sdisabled=""/.test(botao(cheio, "Mensagem Enviada")) && botao(cheio, "Mensagem Enviada").includes("bg-morar-primary"));
conferir("sem IA no ambiente, o campo traz o texto das regras", !/\sdisabled=""/.test(botao(tela(semMensagem, { iaDisponivel: false }), "Copiar Mensagem")));
}

// ------------------------------------------------------- etapas novas que chegam pela planilha
{
const cat = lib("etapas/catalogo");
const { lerMatriz, limparLinha, etapaDaCelula } = lib("kanban/planilha");
const { importarPastas, etapasNovas, excluirLote } = lib("server/pastas");
const { listarRegras, salvarRegra, removerEtapaNova } = lib("server/etapas");
const { montarPainel, lerDadosRegra, etapaParaRevisar, novoCard, sincronizarEtapas } = lib("etapas/regras");
const { distribuir } = lib("kanban/pastas");
const gestor = { uid: "g", nome: "Gestor" };
const NOME = "Análise complementar na agência";
const lida = lerMatriz([
  ["Etapa do processo", "1º Proponente"],
  [`2.06 - ${NOME}`, "Cliente Teste"],
  ["4,08 – Vistoria do imóvel", "Outra Teste"],
  ["9.50", "Sem Nome"],
  ["7.7 - curta demais", "Sem Padrão"],
]);
conferir("linha com etapa inédita não é descartada", lida.linhas.map((l) => l.etapa).join() === "2.06,4.08" && lida.linhas[0].etapaNome === NOME);
conferir("código sem descrição ou fora do padrão continua de fora", lida.ignoradas.length === 2);
conferir("etapa conhecida não leva nome", !("etapaNome" in etapaDaCelula("2.05 - Crédito Aprovado")) && etapaDaCelula("3.1").etapa === "3.10");
const linhas = lida.linhas.map((l) => limparLinha(JSON.parse(JSON.stringify(l))));
conferir("o servidor aceita a etapa nova só com o nome", linhas.every(Boolean) && limparLinha({ cliente: "X", etapa: "2.06" }) === null);

cat.redefinirEtapas([]);
const db = bancoDaFila();
conferir("a prévia aponta as etapas novas sem gravar", (await etapasNovas(db, linhas)).map((x) => x.codigo).join() === "2.06,4.08" && db.docs.size === 0);
const feito = await importarPastas(db, linhas, "novas.xlsx", gestor, "2026-12-13T12:00:00.000Z");
const regraDe = (c) => db.docs.get(`configuracoes_etapas/${c}`);
const r206 = regraDe("2.06");
conferir("a importação grava a regra das etapas novas", feito.novas === 2 && feito.regrasSugeridas.join() === "2.06,4.08" && !!r206);
conferir("marcada como criada e não revisada", r206.criadaAutomaticamente === true && r206.revisadaPeloGestor === false && r206.nomeEtapa === NOME);
conferir("cargo pelo grupo do código", r206.cargo === "analista" && regraDe("4.08").cargo === "assistente" && r206.colaboradorNome === "Paulo Fianco");
conferir("próxima é a seguinte em ordem e o desvio é 3.99", r206.proximaEtapa === "2.07" && r206.seNaoContinuar === "3.99" && regraDe("4.08").proximaEtapa === "5.03");
conferir("prazo de 3 dias úteis", cat.etapaDoCatalogo("2.06").slaDias === 3);
conferir("regra e mensagem padrão citam a etapa", r206.acao.includes(`2.06 - ${NOME}`) && r206.mensagens.padrao.includes(`2.06 - ${NOME}`));

cat.redefinirEtapas([]); // outro servidor, que ainda não conhece a etapa
const lidas = await listarRegras(db);
const painel = montarPainel(lidas).map((r) => r.codigo);
conferir("o painel lista a etapa nova em ordem", painel.length === 29 && painel.join().includes("2.051,2.06,2.07") && painel.join().includes("4.03,4.08,5.03"));
conferir("a mensagem sugerida continua com o nome depois de recarregar", lidas.find((r) => r.id === "2.06").mensagens.padrao.includes(NOME));
const card206 = () => montarPainel(lidas).find((r) => r.id === "2.06");
conferir("a badge aparece até salvar", etapaParaRevisar(card206()) && !("nomeEtapa" in novoCard(card206())));
const pasta = [...db.docs].find(([c, d]) => c.startsWith("pastas_operacionais/") && c.split("/").length === 2 && d.etapa === "2.06")[1];
conferir("o card vai para o analista", distribuir(pasta, lidas, []).responsavel === "Paulo");
cat.redefinirEtapas([]);
conferir("etapa sem cadastro não derruba a fila", distribuir(pasta, [], []).regra.codigo === "2.06");
sincronizarEtapas([], ["2.06"]);
conferir("nem some do quadro", cat.ETAPAS_26.some((x) => x.codigo === "2.06"));

await listarRegras(db);
conferir("com pasta na etapa, a exclusão é recusada", (await removerEtapaNova(db, "2.06", gestor))?.status === 409 && !regraDe("2.06").removida);
conferir("etapa do catálogo não é excluída", !!(await removerEtapaNova(db, "4.03", gestor)));

const dados = lerDadosRegra({ ...card206(), acao: "Regra revisada" });
conferir("a API valida a etapa nova", typeof dados !== "string");
const salvo = await salvarRegra(db, { ...dados, colaboradorId: "" }, "2.06", card206().ultimaAlteracao.em, gestor);
conferir("salvar o card remove a badge", !salvo.erro && salvo.revisadaPeloGestor === true && !etapaParaRevisar(salvo) && regraDe("2.06").nomeEtapa === NOME);
conferir("etapa revisada não é excluída", (await removerEtapaNova(db, "2.06", gestor))?.status === 400);

await excluirLote(db, feito.importId, gestor);
conferir("sem pastas, a etapa não revisada é excluída", (await removerEtapaNova(db, "4.08", gestor)) === null && regraDe("4.08").removida === true);
await listarRegras(db);
conferir("e sai do painel", !cat.etapaDoCatalogo("4.08") && !!cat.etapaDoCatalogo("2.06"));
const volta = await importarPastas(db, [linhas[1]], "de-novo.xlsx", gestor, "2026-12-14T12:00:00.000Z");
conferir("reimportada, volta a ser criada", volta.regrasSugeridas.join() === "4.08" && regraDe("4.08").removida === false);
cat.redefinirEtapas([]);
}

// ---------------------------------------------------------------------------- gatilho por volume
{
const { separarPorVolume, acaoDoAlerta, tituloDoAlerta, mensagemDoLote } = lib("kanban/loteVolume");
const { lerEstados, encerrarLotesDentroDoLimite, aguardarLote, retomarLote, carregarAlerta } = lib("server/lotesVolume");
const { gerarParaLote, processarFila } = lib("server/iaCards");
const { listarPastas } = lib("server/pastas");
const { listarRegras } = lib("server/etapas");
const { regraPadrao, lerDadosRegra } = lib("etapas/regras");

const regraLote = { ...regraPadrao("0.99"), cardNaEntrada: false, alertarPorVolume: true, limiteVolume: 5, responsavelAlertaVolume: "uid-andressa", responsavelAlertaVolumeNome: "Andressa Souza" };
conferir("limite inválido é recusado", typeof lerDadosRegra({ ...regraLote, limiteVolume: 0 }) === "string");
const lidaLote = lerDadosRegra(regraLote);
conferir("a API guarda o modo, o limite e o responsável", lidaLote.alertarPorVolume && lidaLote.cardNaEntrada === false && lidaLote.limiteVolume === 5 && lidaLote.responsavelAlertaVolume === "uid-andressa");
const antigo = lerDadosRegra({ ...regraPadrao("0.99"), modoAcionamento: "lote_volume", limiteVolume: 4, alertaId: "uid-andressa" });
conferir("o formato anterior de lote é convertido", antigo.cardNaEntrada === false && antigo.alertarPorVolume && antigo.responsavelAlertaVolume === "uid-andressa" && !("modoAcionamento" in antigo));
conferir("card individual não ganha campos", ["cardNaEntrada", "alertarPorDias", "alertarPorVolume"].every((c) => !(c in lerDadosRegra(regraPadrao("0.99")))));

const db = bancoDaFila();
db.docs.set("configuracoes_etapas/0.99", regraLote);
const gestor = { uid: "u1", nome: "Gestor" };
const linhaN = (i) => ({ ...base, cliente: `Cliente Volume ${i}`, numero: String(900 + i), unidade: `${100 + i}`, etapa: "0.99", observacao: "", motivo: "", dataEtapa: null });
const quadro = async (agora) => {
  const regras = await listarRegras(db);
  return separarPorVolume(await listarPastas(db), regras, [], await lerEstados(db), agora);
};

await importarPastas(db, [1, 2, 3, 4].map(linhaN), "v4.xlsx", gestor, "2026-12-01T12:00:00.000Z");
let q = await quadro();
conferir("4 pastas com limite 5: nenhum card na fila", q.individuais.length === 0 && q.alertas.length === 0 && q.silenciosas === 4);
conferir("as 4 pastas ficam salvas no banco", (await listarPastas(db)).length === 4);

const sete = await importarPastas(db, [1, 2, 3, 4, 5, 6, 7].map(linhaN), "v7.xlsx", gestor, "2026-12-02T12:00:00.000Z");
q = await quadro();
const [alerta] = q.alertas;
conferir("7 pastas: um único card resumo, sem cards individuais", q.alertas.length === 1 && q.individuais.length === 0);
conferir("com os 7 clientes, para a responsável configurada", alerta.pastas.length === 7 && alerta.responsavel === "Andressa");
conferir("título e ação a seguir", tituloDoAlerta(alerta) === "Existem 7 pastas paradas na 0.99 — cobrar o correspondente" && acaoDoAlerta(alerta).startsWith("Oi, Andressa! Já acumulamos 7 pastas paradas na etapa 0.99 (acima do limite de 5)."));
const texto = mensagemDoLote(alerta, new Date("2026-12-07T12:00:00.000Z"));
conferir("a mensagem lista os 7 clientes", [1, 2, 3, 4, 5, 6, 7].every((i) => texto.includes(`Cliente Volume ${i} — Pasta nº ${900 + i}`)));

let chamadas = 0;
await processarFila(db, sete.pendentesIA.slice(0, 6), async (p, r, f, reserva) => (chamadas++, { ...reserva, origem: "ia" }));
conferir("a importação não gasta IA em pasta de lote", chamadas === 0);

conferir("a mensagem nasce em branco", !(await lerEstados(db))["0.99"]?.mensagem);
const gerada = await gerarParaLote(db, alerta, async () => ({ abertura: "Olá! Abertura da IA.", fechamento: "Fechamento da IA?", origem: "ia" }));
conferir("a pedido, a IA monta e o card guarda", gerada.mensagem.startsWith("Olá! Abertura da IA.") && gerada.mensagem.includes("Cliente Volume 7") && (await lerEstados(db))["0.99"].mensagemHash === alerta.hash);

conferir("cobrar o lote põe em aguardando", (await aguardarLote(db, "0.99", "Cobrei", gestor, "2026-12-02T13:00:00.000Z")) === "ok" && (await quadro(new Date("2026-12-02T14:00:00.000Z"))).alertas[0].aguardando);
const eventos = [...db.docs].filter(([c, d]) => c.startsWith("eventos_auditoria/") && d.tipoEvento === "STATUS_AGUARDANDO");
conferir("a cobrança fica no histórico das 7 pastas", eventos.length === 7 && eventos[0][1].detalhes.loteId === "0.99");

await importarPastas(db, [linhaN(8)], "v8.xlsx", gestor, "2026-12-02T15:00:00.000Z");
q = await quadro(new Date("2026-12-02T16:00:00.000Z"));
conferir("pasta nova devolve o lote à fila", q.alertas[0].aguardando === false && q.alertas[0].retorno === "LOTE_AUMENTOU" && q.alertas[0].pastas.length === 8);
conferir("e a mensagem antiga deixa de valer", q.alertas[0].estado.mensagemHash !== q.alertas[0].hash);
conferir("retomar só vale para lote aguardando", (await retomarLote(db, "0.99", gestor)) === false);

await importarPastas(db, [1, 2, 3, 4].map((i) => ({ ...linhaN(i), etapa: "2.05" })), "saiu.xlsx", gestor, "2026-12-03T12:00:00.000Z");
q = await quadro();
conferir("caiu para dentro do limite: o alerta some e é encerrado", q.alertas.length === 0 && q.silenciosas === 4 && !!(await lerEstados(db))["0.99"].encerradoEm && !(await lerEstados(db))["0.99"].mensagem);
conferir("lote que não existe mais não é cobrado", (await aguardarLote(db, "0.99", "", gestor)) === "nao_existe" && (await carregarAlerta(db, "0.99")) === null);

const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { CartaoAlertaLote } = carregar(path.join(raiz, "src/components/kanban/CartaoAlertaLote.tsx"));
const desenhar = (iaDisponivel) => renderToStaticMarkup(createElement(CartaoAlertaLote, { alerta, feriados: new Set(), iaDisponivel, onGerar: async () => {}, onCopiar() {}, onAguardar: async () => null, onRetomar: async () => null }));
const tela = desenhar(true);
conferir("badge de volume no card", tela.includes("Alerta de Volume · 7 pastas (limite: 5)"));
conferir("lista dos clientes no card", tela.includes("Pastas paradas (7)") && tela.includes("Cliente Volume 7") && tela.includes("Pasta nº 907"));
conferir("campo em branco até Gerar com IA", !tela.includes("Olá!") && tela.includes("Gerar com IA"));
conferir("sem IA, valem as regras", desenhar(false).includes("Olá! Temos 7 pastas paradas"));

const escopo = [{ ...regraLote, id: "0.99" }, { ...regraPadrao("0.99"), id: "0.99__serra", praca: "Serra" }];
const pastaEm = (praca, i) => ({ id: `p${i}`, cliente: `C${i}`, etapa: "0.99", praca, empreendimento: "", etapaDesde: "2026-12-01T12:00:00.000Z", historicoImportacoes: [] });
const porEscopo = separarPorVolume([1, 2, 3, 4, 5, 6].map((i) => pastaEm("Vitória", i)).concat(pastaEm("Serra", 7)), escopo, []);
conferir("cada card conta só as pastas do seu recorte", porEscopo.alertas[0].pastas.length === 6 && porEscopo.individuais.length === 1);
}

// ---------------------------------------------------------------------------- painel sem sugestão da IA
{
const ler = (f) => fs.readFileSync(path.join(raiz, "src", f), "utf8");
const painel = ["components/etapas/CartaoRegraEtapa.tsx", "components/etapas/PainelControle26Etapas.tsx", "lib/hooks/useRegrasEtapas.ts", "app/api/etapas/route.ts"].map(ler).join("");
conferir("o Painel não tem mais sugestão da IA", !/sugestão da ia|sugestão com ia|sugestão ia|sugestaoIA|sugerir/i.test(painel));
conferir("a coluna 2 é o modelo / diretriz", painel.includes("2. O que falar para o corretor (Modelo / Diretriz)"));

const { estadoDaMensagem, COLECAO_PASTAS } = lib("kanban/pastas");
const { regraPadrao, lerDadosRegra, restaurarSalvo } = lib("etapas/regras");
conferir("sugestão gravada em documento antigo é preservada ao salvar", lerDadosRegra({ ...regraPadrao("0.99"), sugestaoIA: "antiga" }).sugestaoIA === "antiga");

const geral = { ...regraPadrao("0.99"), acao: "Regra geral do gestor", mensagens: { padrao: "Olá! Modelo geral." } };
const serra = { ...geral, id: "0.99__serra", praca: "Serra", acao: "Regra da Serra", mensagens: { padrao: "Olá! Diretriz exclusiva da Serra." } };
const pasta = { id: "s1", cliente: "Cliente Serra", etapa: "0.99", praca: "Serra", empreendimento: "", unidade: "", corretor: "", observacao: "", motivo: "", financiamento: "", etapaDesde: "2026-12-01T12:00:00.000Z", historicoImportacoes: [{ dataHora: "2026-12-01T12:00:00.000Z", etapa: "0.99", observacao: "", nomeArquivo: "x" }] };
const db = bancoDaFila();
db.docs.set(`${COLECAO_PASTAS}/s1`, pasta);
const contexto = { regras: [geral, serra], empreendimentos: [], parametros: lib("parametros").PARAMETROS_PADRAO };
const { gerarParaCard } = lib("server/iaCards");
const recebidos = [];
const ia = async (_p, regra, _f, reserva, extra) => (recebidos.push({ regra, extra }), { ...reserva, origem: "ia" });
for (const somenteAcao of [true, false]) await gerarParaCard(db, pasta, contexto, { somenteAcao }, ia);
conferir("ação e mensagem usam a regra e o modelo do card da praça", recebidos.length === 2 && recebidos.every((r) => r.regra.acao === "Regra da Serra" && r.extra.mensagemBase.includes("Diretriz exclusiva da Serra")));

const e = { documentos: [], passos: [], modo: "padrao", falouPorTelefone: false };
conferir("mudar só o modelo pede nova geração", estadoDaMensagem(pasta, serra, e) !== estadoDaMensagem(pasta, { ...serra, mensagens: { padrao: "Olá! Outro." } }, e));
conferir("modelo sugerido não invalida mensagens já geradas", estadoDaMensagem(pasta, regraPadrao("0.99"), e) === estadoDaMensagem(pasta, { ...regraPadrao("0.99"), mensagens: undefined }, e));
}

// ---------------------------------------------------------------------------- gatilho por dias parados
{
const { processarFila } = lib("server/iaCards");
const { dispararPorDias } = lib("server/gatilhoDias");
const { colocarEmAguardando } = lib("server/operacao");
const { listarPastas } = lib("server/pastas");
const { listarRegras } = lib("server/etapas");
const { separarPorVolume } = lib("kanban/loteVolume");
const { distribuir, alertaDeDias, acaoPorDias, COLECAO_PASTAS } = lib("kanban/pastas");
const { regraPadrao, lerDadosRegra } = lib("etapas/regras");
const gestor = { uid: "u1", nome: "Gestor" };
const linha = { ...base, cliente: "Carlos Parado", numero: "555", etapa: "0.07", observacao: "", motivo: "", dataEtapa: null };
const em = (d) => `2026-08-${d}T12:00:00.000Z`;
const montar = (regra) => {
  const db = bancoDaFila();
  db.docs.set("configuracoes_etapas/0.07", regra);
  return db;
};
const quadro = async (db, agora) => separarPorVolume(await listarPastas(db), await listarRegras(db), [], {}, new Date(agora), []);
const rodar = async (db, agora) => dispararPorDias(db, await listarPastas(db), agora);
const gravada = (db) => [...db.docs].find(([c]) => c.startsWith(`${COLECAO_PASTAS}/`) && c.split("/").length === 2)[1];
const eventos = (db, tipo) => [...db.docs].filter(([c, d]) => c.startsWith("eventos_auditoria/") && d.tipoEvento === tipo).length;

conferir("dias inválidos são recusados", typeof lerDadosRegra({ ...regraPadrao("0.07"), alertarPorDias: true, diasParaAlerta: 0 }) === "string");

// (a) card na entrada + alerta em 5 dias úteis (03/08 é segunda; o 5º dia útil é 10/08).
const a = montar({ ...regraPadrao("0.07"), alertarPorDias: true, diasParaAlerta: 5, responsavelAlertaDias: "uid-andressa", responsavelAlertaDiasNome: "Andressa Souza" });
await importarPastas(a, [linha], "a.xlsx", gestor, em("03"));
conferir("a pasta entra já com card", (await quadro(a, em("03"))).individuais.length === 1);
const [p0] = await listarPastas(a);
await colocarEmAguardando(a, p0.id, "Cobrei", gestor, em("07"));
await rodar(a, em("07"));
conferir("antes da meta continua aguardando", gravada(a).statusOperacional === "AGUARDANDO" && !gravada(a).alertaDias);
const [volta] = await rodar(a, em("10"));
conferir("ao atingir 5 dias volta para a fila ativa", volta.statusOperacional === "ATIVO" && volta.retornoMotivo === "DIAS_NA_ETAPA" && gravada(a).statusOperacional === "ATIVO" && !gravada(a).aguardandoPrazoEm);
const regrasA = await listarRegras(a);
conferir("com a meta na badge e o responsável do alerta", alertaDeDias(volta, distribuir(volta, regrasA, []).regra) === 5 && distribuir(volta, regrasA, []).responsavel === "Andressa");
conferir("a ação a seguir fala dos dias", acaoPorDias("Andressa", "Carlos Parado", "0.07", 5, 5).startsWith("Oi, Andressa! A pasta de Carlos já completou 5 dias úteis na etapa 0.07"));
await rodar(a, em("11"));
conferir("um disparo por ciclo", eventos(a, "ALERTA_DIAS") === 1);
await colocarEmAguardando(a, p0.id, "Cobrei de novo", gestor, em("11"));
await rodar(a, em("12"));
conferir("cobrada no ciclo, continua aguardando", gravada(a).statusOperacional === "AGUARDANDO");
await rodar(a, em("17"));
conferir("no ciclo seguinte (10 dias) volta outra vez", gravada(a).statusOperacional === "ATIVO" && gravada(a).alertaDias.ciclo === 2 && eventos(a, "ALERTA_DIAS") === 2);

// (b) sem card na entrada: só aparece ao atingir 3 dias.
const b = montar({ ...regraPadrao("0.07"), cardNaEntrada: false, alertarPorDias: true, diasParaAlerta: 3 });
const feito = await importarPastas(b, [linha], "b.xlsx", gestor, em("03"));
let q = await quadro(b, em("05"));
conferir("entra silenciosa, mas fica no banco", q.individuais.length === 0 && q.silenciosas === 1 && (await listarPastas(b)).length === 1);
let chamadas = 0;
await processarFila(b, feito.pendentesIA, async (p, r, f, reserva) => (chamadas++, { ...reserva, origem: "ia" }), () => new Date(em("03")));
conferir("e não gasta IA sem card", chamadas === 0);
await rodar(b, em("06"));
q = await quadro(b, em("06"));
conferir("aos 3 dias úteis o card é criado", q.individuais.length === 1 && q.silenciosas === 0 && gravada(b).alertaDias.meta === 3);

const c = montar({ ...regraPadrao("0.07"), alertarPorVolume: true, limiteVolume: 1 });
await importarPastas(c, [linha, { ...linha, cliente: "Outra", numero: "556" }], "c.xlsx", gestor, em("03"));
q = await quadro(c, em("03"));
conferir("entrada e volume são independentes", q.individuais.length === 2 && q.alertas.length === 1 && q.silenciosas === 0);

// SLA editado no card.
const { slaDaRegra } = lib("etapas/regras");
const { salvarRegra } = lib("server/etapas");
const padrao001 = regraPadrao("0.01");
conferir("sem edição vale o SLA do catálogo", slaDaRegra(padrao001) === 5 && !("slaDiasUteis" in lerDadosRegra(padrao001)));
conferir("o SLA digitado é guardado; 0 = sem SLA", lerDadosRegra({ ...padrao001, slaDiasUteis: 8 }).slaDiasUteis === 8 && slaDaRegra({ codigo: "0.01", slaDiasUteis: 0 }) === null);
conferir("SLA inválido é recusado", [-1, 1.5, 1000, "3"].every((v) => typeof lerDadosRegra({ ...padrao001, slaDiasUteis: v }) === "string"));
const s = montar(regraPadrao("0.07"));
const salvo = await salvarRegra(s, lerDadosRegra({ ...regraPadrao("0.01"), slaDiasUteis: 8 }), "0.01", null, gestor);
conferir("salvar o card grava o SLA e registra no log", (await listarRegras(s)).find((r) => r.id === "0.01").slaDiasUteis === 8 && salvo.ultimaAlteracao.resumo.includes("SLA: 5 dias úteis → 8 dias úteis"));

const geral10 = { ...regraPadrao("0.07"), slaDiasUteis: 10 };
const serra2 = { ...regraPadrao("0.07"), id: "0.07__serra", praca: "Serra", slaDiasUteis: 2 };
const vencida = (praca) => {
  const p = card({ etapa: "0.07", praca, empreendimento: "", etapaDesde: em("03") });
  return alertasDaPasta(p, PARAMETROS_PADRAO, new Date(em("10")), undefined, distribuir(p, [geral10, serra2], []).regra).some((a) => a.id === "sla");
};
conferir("o atraso segue o SLA do card da praça", vencida("Serra") && !vencida("Vitória"));

const w = montar({ ...regraPadrao("0.07"), slaDiasUteis: 8 });
await importarPastas(w, [linha], "w.xlsx", gestor, em("03"));
const [pw] = await listarPastas(w);
await colocarEmAguardando(w, pw.id, "Cobrei", gestor, em("03"));
conferir("a espera usa o SLA do card", gravada(w).aguardandoPrazoEm === prazoDeEspera("0.07", em("03"), undefined, { codigo: "0.07", slaDiasUteis: 8 }).prazoEm && gravada(w).aguardandoPrazoEm > prazoDeEspera("0.07", em("03")).prazoEm);
}

// Auditoria do celular: sessão, e-mail do Dono e saída com alterações não salvas.
{
  const { aoReceberPerfil, aoFalharPerfil } = lib("auth/perfilAoVivo");
  const bom = aoReceberPerfil(null, "u1", { existe: true, doCache: false, dados: { nome: "Ana", ativo: true } });
  conferir("perfil lido do servidor", bom.profile.uid === "u1" && bom.profile.nome === "Ana");
  conferir("cache vazio sem sinal não derruba o perfil", aoReceberPerfil(bom, "u1", { existe: false, doCache: true }) === bom);
  conferir("cache vazio antes da primeira resposta continua carregando", aoReceberPerfil(null, "u1", { existe: false, doCache: true }) === null);
  conferir("o servidor dizendo que não há perfil vale", aoReceberPerfil(bom, "u1", { existe: false, doCache: false }).profile === null);
  conferir("resposta igual não redesenha", aoReceberPerfil(bom, "u1", { existe: true, doCache: true, dados: { nome: "Ana", ativo: true } }) === bom);
  conferir("falha de rede mantém o perfil", aoFalharPerfil(bom, "u1", "unavailable") === bom);
  conferir("acesso negado não mantém", aoFalharPerfil(bom, "u1", "permission-denied").profile === null);
  conferir("nem o perfil de outra pessoa", aoFalharPerfil(bom, "u2", "unavailable").profile === null);

  const cargos = lib("auth/cargos");
  conferir("o Dono é o do ambiente", cargos.ehEmailDoDono("DONO@exemplo.test") && !cargos.ehEmailDoDono("outra@exemplo.test"));
  const arquivo = path.join(raiz, "src/lib/auth/cargos.ts");
  const guardado = cache.get(arquivo);
  cache.delete(arquivo);
  delete process.env.NEXT_PUBLIC_OWNER_EMAIL;
  delete process.env.OWNER_EMAIL;
  const semVariavel = lib("auth/cargos");
  conferir("sem a variável ninguém é Dono, nem e-mail vazio", !semVariavel.ehEmailDoDono("") && !semVariavel.ehGestao({ email: "", role: "assistente" }) && !semVariavel.ehDonoOuAdministrador({ email: "" }));
  cache.set(arquivo, guardado);
  process.env.NEXT_PUBLIC_OWNER_EMAIL = "dono@exemplo.test";

  const { trocaDeTela } = lib("hooks/useAvisoDeSaida");
  const clique = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  const aqui = "http://localhost:3000/painel-administrador/26-etapas";
  const link = (href, extra = {}) => ({ href, target: "", download: false, ...extra });
  conferir("menu interno pede confirmação", trocaDeTela(clique, link("/fila-kanban"), aqui));
  conferir(
    "nova aba, mesma tela e outro site não pedem",
    !trocaDeTela({ ...clique, ctrlKey: true }, link("/fila-kanban"), aqui) &&
      !trocaDeTela(clique, link("/fila-kanban", { target: "_blank" }), aqui) &&
      !trocaDeTela(clique, link(aqui + "#x"), aqui) &&
      !trocaDeTela(clique, link("https://exemplo.test/x"), aqui)
  );
}

// ---------------------------------------------------------------------------- filtros de situação
{
const { concluirAcao, reabrirAcao, colocarEmAguardando, guardarMensagemCopiada } = lib("server/operacao");
const { dispararPorDias } = lib("server/gatilhoDias");
const { importarPastas, listarPastas, idDaPasta } = lib("server/pastas");
const { separarPorVolume } = lib("kanban/loteVolume");
const { regraPadrao } = lib("etapas/regras");
const { concluida, ultimaPassagem, avancoRecente, atraso, situacaoDoCard, pertenceA, ABAS } = lib("kanban/situacao");
const gestor = { uid: "u1", nome: "Gestora Ana" };
const linha = { ...base, cliente: "Carla Filtro", numero: "777", etapa: "0.07", observacao: "", motivo: "", dataEtapa: null };
const em = (d) => `2026-08-${d}T12:00:00.000Z`;
const id = idDaPasta(linha);
const db = bancoDaFila();
const regra = { ...regraPadrao("0.07"), alertarPorDias: false };
db.docs.set("configuracoes_etapas/0.07", regra);
const card = () => ({ ...db.docs.get(`pastas_operacionais/${id}`), id });
const sit = (d) => situacaoDoCard(card(), regra, new Date(em(d)));
const eventos = (t) => [...db.docs].filter(([c, v]) => c.startsWith("eventos_auditoria/") && v.tipoEvento === t).length;

await importarPastas(db, [linha], "a.xlsx", gestor, em("03"));
conferir("cinco abas, a primeira é Pendentes", ABAS.length === 5 && ABAS[0].id === "pendentes");
conferir("dentro do SLA é pendente", sit("05") === "PENDENTE" && atraso(card(), regra, new Date(em("10"))) === null);
conferir("passou do SLA é atrasado, com os dias além do prazo", sit("12") === "ATRASADO" && atraso(card(), regra, new Date(em("12"))).dias === 2);

await colocarEmAguardando(db, id, "Cobrei", gestor, em("04"));
conferir("cobrada fica aguardando, com quem cobrou", sit("05") === "AGUARDANDO" && card().aguardandoPorNome === "Gestora Ana");

await guardarMensagemCopiada(db, card(), "Oi, corretor!", gestor, em("04"));
conferir("conclui a ação", (await concluirAcao(db, id, "Documentos recebidos", gestor, em("05"))) === "ok");
conferir(
  "concluída guarda quem, quando, resumo e mensagem",
  sit("12") === "CONCLUIDO" && card().conclusao.porNome === "Gestora Ana" && card().conclusao.em === em("05") && card().conclusao.resumo === "Documentos recebidos" && card().conclusao.mensagem === "Oi, corretor!" && !card().aguardandoPrazoEm && !card().aguardandoPorNome && eventos("ACAO_CONCLUIDA") === 1
);
conferir("não conclui duas vezes", (await concluirAcao(db, id, "", gestor, em("05"))) === "ja_concluida");
await importarPastas(db, [linha], "b.xlsx", gestor, em("06"));
conferir("planilha sem novidade mantém concluída", concluida(card()));
await importarPastas(db, [{ ...linha, observacao: "Faltou holerite" }], "c.xlsx", gestor, em("06"));
conferir("observação nova reabre", !card().conclusao && sit("07") === "PENDENTE" && card().retornoMotivo === "OBSERVACAO_ALTERADA");

await concluirAcao(db, id, "", gestor, em("07"));
conferir("reabre à mão", (await reabrirAcao(db, id, gestor, em("07"))) && !card().conclusao && eventos("ACAO_REABERTA") === 1 && !(await reabrirAcao(db, id, gestor, em("07"))));

await concluirAcao(db, id, "", gestor, em("07"));
await importarPastas(db, [{ ...linha, observacao: "Faltou holerite", etapa: "0.99" }], "d.xlsx", gestor, em("10"));
const passagem = ultimaPassagem(card());
conferir("troca de etapa reabre", !card().conclusao && card().etapa === "0.99");
conferir("avanço mostra de onde veio e quem importou", passagem.de === "0.07" && passagem.para === "0.99" && passagem.sentido === "avanco" && passagem.porNome === "Gestora Ana");
conferir("avanço conta como feito por 7 dias", !!avancoRecente(card(), new Date(em("15"))) && avancoRecente(card(), new Date(em("20"))) === null);
await importarPastas(db, [{ ...linha, etapa: "0.07" }], "e.xlsx", gestor, em("11"));
conferir("voltar de etapa é retorno, não conclusão", ultimaPassagem(card()).sentido === "retorno" && avancoRecente(card(), new Date(em("12"))) === null);

conferir(
  "cada situação cai na aba certa",
  pertenceA("pendentes", "ATRASADO", false) && pertenceA("atrasados", "ATRASADO", false) && !pertenceA("atrasados", "AGUARDANDO", false) && !pertenceA("pendentes", "CONCLUIDO", false) &&
    pertenceA("concluidos", "PENDENTE", true) && pertenceA("pendentes", "PENDENTE", true) && !pertenceA("concluidos", "PENDENTE", false) && pertenceA("todos", "AGUARDANDO", false)
);

// Gatilho de dias: concluir vale como cobrança, e o ciclo seguinte traz de volta.
const porDias = bancoDaFila();
porDias.docs.set("configuracoes_etapas/0.07", { ...regraPadrao("0.07"), alertarPorDias: true, diasParaAlerta: 5 });
await importarPastas(porDias, [linha], "a.xlsx", gestor, em("03"));
await concluirAcao(porDias, id, "", gestor, em("10"));
await dispararPorDias(porDias, await listarPastas(porDias), em("11"));
conferir("concluída no ciclo atual não volta", !!porDias.docs.get(`pastas_operacionais/${id}`).conclusao);
const [voltou] = await dispararPorDias(porDias, await listarPastas(porDias), em("17"));
conferir("no ciclo seguinte volta para a fila", !voltou.conclusao && voltou.retornoMotivo === "DIAS_NA_ETAPA" && !porDias.docs.get(`pastas_operacionais/${id}`).conclusao);

// Lote por volume: concluída não conta como parada, mas continua visível.
const volume = { ...regraPadrao("0.07"), cardNaEntrada: false, alertarPorDias: false, alertarPorVolume: true, limiteVolume: 1 };
const pasta = (n, extra = {}) => ({ ...card(), id: `p${n}`, etapa: "0.07", ...extra });
const feita = pasta(3, { conclusao: { em: em("11"), etapaDesde: card().etapaDesde } });
const separado = separarPorVolume([pasta(1), pasta(2), feita], [volume], [], {}, new Date(em("12")));
conferir("concluída sai do lote e segue com card", separado.alertas[0].pastas.length === 2 && separado.individuais.map((p) => p.id).join() === "p3");
}

// Playbook da equipe.
const { montarPlaybook, textoWhatsApp, textoCompleto } = lib("etapas/playbook");
const { montarPainel: painelDoPlaybook } = lib("etapas/regras");
const equipePlaybook = ["Catharina Souza", "Eliane Neves", "Andressa Lima", "Paulo Fianco", "Calazans"];
const salvasPlaybook = [
  { ...regraPadrao("0.80"), praca: "Vila Velha", colaboradorNome: "Eliane Neves" },
  { ...regraPadrao("0.80"), id: "0.80__serra", praca: "Serra", colaboradorNome: "Calazans", alertarPorDias: true, diasParaAlerta: 2, responsavelAlertaDiasNome: "Paulo Fianco" },
  { ...regraPadrao("2.05"), id: "2.05__p", produto: "Vista dos Colibris", colaboradorNome: "Calazans" },
];
const play = montarPlaybook(painelDoPlaybook(salvasPlaybook.map((r) => ({ ...r, ultimaAlteracao: { porNome: "x", em: "2026-12-01", resumo: "" } }))), equipePlaybook, "14/12/2026 às 10:00");
const trecho = (c) => play.etapas.find((e) => e.codigo === c).narrativa.join("\n");
conferir("playbook percorre as etapas em ordem, da 0.01 à 9.09", play.etapas[0].codigo === "0.01" && play.etapas.at(-1).codigo === "9.09" && play.etapas.length === ETAPAS_26.length);
conferir("playbook nomeia por praça", trecho("0.01").includes("*Catharina* (Serra, Vitória e Jardim Camburi) e *Eliane* (Vila Velha)"));
conferir("playbook passa o bastão para quem cuida da próxima", trecho("0.01").includes("*0.99 - Pasta completa*, onde quem assume é *Paulo*") && trecho("0.01").includes("*3.99 - Venda cancelada*, onde quem assume é *Paulo*"));
conferir("playbook reflete a pessoa e o alerta salvos no card", trecho("0.80").includes("*Calazans* (Serra)") && trecho("0.80").includes("o alerta vai para *Paulo*"));
conferir("playbook narra pelo card salvo e avisa a praça sem card", trecho("0.80").indexOf("*Calazans* (Serra)") > 0 && trecho("0.80").includes("sem card salvo para a praça") === false);
conferir("playbook avisa a exceção por produto", trecho("2.05").includes("Exceção para o produto Vista dos Colibris: quem cuida é *Calazans*"));
const lider = (n) => play.comando.find((c) => c.nome === n);
conferir("quadro de comando lista etapas e alertas", lider("Andressa").etapas.includes("5.03") && lider("Calazans").etapas.includes("0.80 (Serra)") && lider("Paulo").alertas.join().includes("0.80"));
conferir("resumo do WhatsApp usa negrito e o completo traz as fichas", textoWhatsApp(play).includes("*0.01 - Inclusão da pasta* (5d)") && textoCompleto(play).includes("Regra do Gestor:") && !textoCompleto(play).includes("*"));

{
  const { preencherPasta, nomeDaImobiliaria } = lib("etapas/mensagens");
  const { mensagemDaPasta } = lib("kanban/pastas");
  const { regraPadrao } = lib("etapas/regras");
  const pasta = { id: "i", etapa: "0.01", cliente: "Ana", empreendimento: "Vista", unidade: "101", corretor: "CORDEIRO IMÓVEIS", observacao: "", motivo: "", praca: "", financiamento: "", renda: null, avaliacao: null, historicoImportacoes: [], etapaDesde: "2026-12-01T12:00:00.000Z" };
  const regra = { ...regraPadrao("0.01"), mensagens: { padrao: "Olá! {imobiliaria}, cadastro de {cliente}. {imobiliária} / {corretor} / { Imobiliaria }" } };
  const texto = mensagemDaPasta(regra, pasta);
  conferir("{imobiliaria} e variações saem com o nome da imobiliária, sem chaves", texto.startsWith("Olá! Cordeiro Imóveis, cadastro de Ana. Cordeiro Imóveis / Cordeiro Imóveis / Cordeiro Imóveis") && !/[{}]/.test(texto));
  conferir("a coluna Imobiliária vale mais que o corretor; sem nenhum, parceiro", nomeDaImobiliaria({ imobiliaria: "MGF Negócios", corretor: "Zé · Outra" }) === "MGF Negócios" && nomeDaImobiliaria({ corretor: "Zé · OUTRA CASA" }) === "Outra Casa" && nomeDaImobiliaria({ corretor: "" }) === "parceiro");
  conferir("{imobiliaria} sem nome vira parceiro e {cliente} é preenchido", preencherPasta("Olá, {imobiliaria}! { Cliente }", { cliente: "Ana", imobiliaria: "", corretor: "" }) === "Olá, parceiro! Ana");
  conferir("nenhuma chave sai crua, mesmo desconhecida", preencherPasta("Olá {nome}! Pasta de {cliente}. {observacao}", pasta) === "Olá! Pasta de Ana.");
  conferir("mensagem já salva com a chave crua é preenchida na exibição", preencherPasta("Olá! {imobiliária}, {cliente} ({empreendimento}, {unidade})", pasta) === "Olá! Cordeiro Imóveis, Ana (Vista, 101)");
}

{
  const { registrarMensagemEnviada, concluirAcao } = lib("server/operacao");
  const { importarPastas, excluirLote, idDaPasta } = lib("server/pastas");
  const autora = { uid: "u9", nome: "Catharina" };
  const db = bancoDaFila();
  const linha = { ...base, cliente: "Dora Envio", numero: "888", etapa: "0.01", observacao: "", motivo: "", dataEtapa: null, corretor: "Zé · CASA NOVA", imobiliaria: "" };
  const id = idDaPasta(linha);
  const card = () => db.docs.get(`pastas_operacionais/${id}`);
  const { importId } = await importarPastas(db, [linha], "a.xlsx", autora, "2026-12-01T12:00:00.000Z");
  const texto = "  Olá, {cliente}!\nLinha editada à mão.\n\n* rodapé ";
  const um = await registrarMensagemEnviada(db, id, texto, autora, "2026-12-02T12:00:00.000Z");
  const { listarMensagensEnviadas, migrarHistoricoDaPasta } = lib("server/mensagensEnviadas");
  const { listarPastas } = lib("server/pastas");
  const historico = () => listarMensagensEnviadas(db, id);
  const primeiro = (await historico())[0];
  conferir(
    "mensagem enviada grava texto exato, autor, data, etapa, imobiliária e cliente",
    db.docs.get(`pastas_operacionais/${id}/mensagens_enviadas/${um.id}`)?.texto === texto && primeiro.texto === texto && !card().mensagensEnviadas && card().totalMensagensEnviadas === 1 && card().ultimaMensagemEnviada.porNome === "Catharina" && um.enviadoPorUid === "u9" && um.enviadoPorNome === "Catharina" &&
      um.enviadoEm === "2026-12-02T12:00:00.000Z" && um.etapa.codigo === "0.01" && um.etapa.nome === "Inclusão da pasta" && um.imobiliaria === "Casa Nova" && um.cliente === "Dora Envio" && !!um.id && card().ultimaMensagem.texto === texto
  );
  const evento = [...db.docs.values()].find((d) => d.tipoEvento === "MENSAGEM_ENVIADA");
  conferir("auditoria guarda o envio com o texto integral", evento?.detalhes.texto === texto && evento.detalhes.mensagemId === um.id && evento.autorNome === "Catharina");
  await registrarMensagemEnviada(db, id, "Segunda", autora, "2026-12-03T12:00:00.000Z");
  await concluirAcao(db, id, "", autora, "2026-12-03T13:00:00.000Z");
  await importarPastas(db, [{ ...linha, etapa: "0.07", observacao: "Novidade" }], "b.xlsx", autora, "2026-12-04T12:00:00.000Z");
  conferir("reimportação mantém o histórico de envios intacto", card().etapa === "0.07" && card().totalMensagensEnviadas === 2 && (await historico()).map((m) => m.texto).join("|") === `Segunda|${texto}` && (await historico())[1].etapa.codigo === "0.01");
  const naFila = async () => (await listarPastas(db)).find((p) => p.id === id);
  conferir("a fila leva só o total e o último envio", (await naFila()).totalMensagensEnviadas === 2 && (await naFila()).ultimaMensagemEnviada.em === "2026-12-03T12:00:00.000Z" && !JSON.stringify(await naFila()).includes("Segunda\",\"enviadoPorUid"));

  // Array gravado pela versão anterior do portal: aparece junto, e a migração não perde nem duplica.
  const antiga = { ...um, id: "antiga-1", texto: "Do array", enviadoEm: "2026-12-05T12:00:00.000Z", enviadoPorNome: "Andressa" };
  db.docs.set(`pastas_operacionais/${id}`, { ...card(), mensagensEnviadas: [antiga] });
  conferir("array antigo entra no total, no selo e no histórico", (await naFila()).totalMensagensEnviadas === 3 && (await naFila()).ultimaMensagemEnviada.porNome === "Andressa" && !(await naFila()).mensagensEnviadas && (await historico()).length === 3);
  await migrarHistoricoDaPasta(db, id);
  await migrarHistoricoDaPasta(db, id);
  conferir("copiar para a subcoleção mantém o array e não duplica", card().mensagensEnviadas.length === 1 && (await historico()).length === 3 && (await naFila()).totalMensagensEnviadas === 3 && !!db.docs.get(`pastas_operacionais/${id}/mensagens_enviadas/antiga-1`));
  await migrarHistoricoDaPasta(db, id, { retirarArray: true });
  conferir("retirar o array conserva total, último envio e textos", !card().mensagensEnviadas && card().totalMensagensEnviadas === 3 && (await naFila()).ultimaMensagemEnviada.porNome === "Andressa" && (await historico()).map((m) => m.texto).join("|") === `Do array|Segunda|${texto}`);
  conferir("histórico de pasta que não existe é nulo", (await listarMensagensEnviadas(db, "0".repeat(40))) === null);
  const { LIMITE_MENSAGEM } = lib("types/index");
  await registrarMensagemEnviada(db, id, "a".repeat(LIMITE_MENSAGEM), autora, "2026-12-06T12:00:00.000Z");
  conferir("mensagem de 8.000 caracteres é guardada inteira", LIMITE_MENSAGEM === 8000 && (await historico())[0].texto.length === 8000);
  conferir("a cópia usa o mesmo limite do envio", /corpo\.texto\.slice\(0, LIMITE_MENSAGEM\)/.test(fs.readFileSync(path.join(raiz, "src/app/api/kanban/[id]/mensagem/route.ts"), "utf8")));
  conferir("envio em pasta que não existe não grava", (await registrarMensagemEnviada(db, "0".repeat(40), "x", autora)) === null);
  const so = bancoDaFila();
  const lote = await importarPastas(so, [linha], "a.xlsx", autora, "2026-12-01T12:00:00.000Z");
  await registrarMensagemEnviada(so, id, "Enviada", autora, "2026-12-02T12:00:00.000Z");
  await excluirLote(so, lote.importId, autora);
  conferir("excluir o lote não apaga card com mensagem enviada", so.docs.get(`pastas_operacionais/${id}`)?.totalMensagensEnviadas === 1);
}

{
  const { definirDocumentosBasicos, lerDocumentosBasicos, listaPadrao, documentosDaPasta, DOCUMENTOS_BASICOS } = lib("kanban/documentos");
  const { carregarDocumentosBasicos, carregarDocumentosBasicosOuPadrao, iniciarDocumentosBasicos, salvarDocumentosBasicos } = lib("server/documentosBasicos");
  const { mensagemDaPasta } = lib("kanban/pastas");
  const { marcarDocumento } = lib("server/pastas");
  const { regraPadrao } = lib("etapas/regras");
  const admin = { uid: "a1", nome: "Administradora" };
  const db = bancoDaFila();
  const gravado = () => db.docs.get("configuracoes/documentosBasicos");
  const pasta = { id: "d", etapa: "0.01", cliente: "Ana", empreendimento: "", unidade: "", corretor: "CASA NOVA", observacao: "Falta comprovante de renda", motivo: "", praca: "", financiamento: "", renda: null, avaliacao: null, historicoImportacoes: [], etapaDesde: "2026-12-01T12:00:00.000Z" };

  conferir("sem nada gravado vale o padrão, e a leitura não grava", (await carregarDocumentosBasicos(db)).length === DOCUMENTOS_BASICOS.length && !gravado());
  await iniciarDocumentosBasicos(db);
  conferir("a primeira abertura do Painel grava o padrão", gravado().itens.map((d) => d.titulo).join() === DOCUMENTOS_BASICOS.map((d) => d.texto).join() && gravado().itens.every((d, i) => d.ativo && d.ordem === i + 1));

  const custom = lerDocumentosBasicos([
    { id: "basico_novo", titulo: "  Comprovante de   estado   imigratório ", ativo: true, ordem: 2 },
    { id: "ficha_morar", titulo: "Ficha Morar revisada", ativo: true, ordem: 1 },
    { id: "renda", titulo: "Comprovante de Renda", ativo: false, ordem: 3 },
  ]);
  const aberta = await iniciarDocumentosBasicos(db);
  const salvo = await salvarDocumentosBasicos(db, custom, aberta.versao, admin, "2026-12-02T10:00:00.000Z");
  conferir("salvar com a versão aberta grava e devolve a nova", !salvo.conflito && salvo.versao === "2026-12-02T10:00:00.000Z");
  const atrasado = await salvarDocumentosBasicos(db, listaPadrao(), aberta.versao, { uid: "a2", nome: "Outro" });
  conferir("quem abriu antes recebe conflito, com o nome de quem salvou, e nada muda", atrasado.conflito === true && atrasado.porNome === "Administradora" && gravado().itens.length === 3);
  definirDocumentosBasicos(null);
  await carregarDocumentosBasicos(db);
  const docs = documentosDaPasta(pasta);
  conferir("o checklist usa os ativos do banco, em ordem", docs.slice(0, 2).map((d) => d.texto).join("|") === "Ficha Morar revisada|Comprovante de estado imigratório");
  conferir("básico desativado sai da lista, mas o pedido na observação aparece", !docs.some((d) => d.id === "renda") && docs.some((d) => d.daObservacao && /renda/i.test(d.texto)));
  const texto = mensagemDaPasta({ ...regraPadrao("0.01"), mensagens: { padrao: "Olá! {imobiliaria}, sobre {cliente}." } }, { ...pasta, observacao: "" });
  conferir("a mensagem cobra a lista configurada, com a imobiliária no lugar da chave", texto.startsWith("Olá! Casa Nova, sobre Ana.") && texto.includes("• Ficha Morar revisada") && texto.includes("• Comprovante de estado imigratório") && !texto.includes("Carteira de Trabalho") && !/[{}]/.test(texto));
  conferir("0.99 usa a lista e a partir da 2.00 ela sai", documentosDaPasta({ ...pasta, etapa: "0.99", observacao: "" }).length === 2 && documentosDaPasta({ ...pasta, etapa: "2.00", observacao: "" }).length === 0);
  db.docs.set("pastas_operacionais/d", pasta);
  definirDocumentosBasicos(null);
  conferir("o servidor aceita a baixa de um item novo", await marcarDocumento(db, "d", "basico_novo", true, admin));
  const historico = [...db.docs].filter(([c]) => c.startsWith("configuracoes/documentosBasicos/historico/"));
  conferir("salvar guarda a lista anterior e quem mudou", historico.length === 1 && historico[0][1].porNome === "Administradora" && historico[0][1].anterior.length === DOCUMENTOS_BASICOS.length);
  await iniciarDocumentosBasicos(db);
  conferir("abrir o Painel de novo não sobrescreve a lista salva", gravado().itens.length === 3);
  conferir(
    "lista com nome vazio, repetido ou id inválido é recusada",
    [[{ id: "a", titulo: " " }], [{ id: "a", titulo: "RG" }, { id: "b", titulo: "rg" }], [{ id: "obs:x", titulo: "X" }], "x"].every((l) => typeof lerDocumentosBasicos(l) === "string")
  );
  conferir("restaurar volta aos itens originais", listaPadrao().length === DOCUMENTOS_BASICOS.length);
  const erroOriginal = console.error;
  console.error = () => {};
  const reserva = await carregarDocumentosBasicosOuPadrao({ collection: () => ({ doc: () => ({ get: async () => { throw new Error("sem rede"); } }) }) });
  console.error = erroOriginal;
  conferir("falha ao ler os documentos básicos cai na lista padrão", reserva.length === DOCUMENTOS_BASICOS.length && documentosDaPasta({ ...pasta, observacao: "" }).length === DOCUMENTOS_BASICOS.length);
  definirDocumentosBasicos(null);
}

// ---------------------------------------------------------------------------- cadastro público
{
  const { lerPedidoDeCadastro } = lib("utils/cadastro");
  const { registrarTentativaDeCadastro, TENTATIVAS_POR_JANELA, JANELA_MS } = lib("server/limiteCadastro");
  const cargos = ["corretor"];
  const bom = { nome: "Ana", email: "  Ana@Exemplo.COM ", senha: "segredo1", cargo: "corretor", telefone: "(27) 99999-0000", cpf: "111.222.333-44", creci: "", dataNascimento: "1990-01-01", imobiliaria: "Casa" };
  conferir("cadastro válido passa com o e-mail normalizado", lerPedidoDeCadastro(bom, cargos).email === "ana@exemplo.com");
  conferir(
    "campo extra, tipo errado, excesso de tamanho e corpo que não é objeto são recusados",
    [{ ...bom, role: "gerencia" }, { ...bom, nome: 1 }, { ...bom, senha: "x".repeat(129) }, { ...bom, nome: "x".repeat(121) }, { ...bom, cargo: "dono" }, [bom], null].every((c) => typeof lerPedidoDeCadastro(c, cargos) === "string")
  );
  const db = bancoDaFila();
  const tentar = (ip, quando) => registrarTentativaDeCadastro(db, ip, quando);
  const feitas = [];
  for (let i = 0; i <= TENTATIVAS_POR_JANELA; i++) feitas.push(await tentar("10.0.0.1", 1000 + i));
  conferir("passa do limite e é barrado; outro IP segue", feitas.filter(Boolean).length === TENTATIVAS_POR_JANELA && feitas.at(-1) === false && (await tentar("10.0.0.2", 2000)));
  conferir("a janela seguinte libera de novo, e o IP não fica em claro", (await tentar("10.0.0.1", 1000 + JANELA_MS)) && !JSON.stringify([...db.docs]).includes("10.0.0"));
}

// ---------------------------------------------------------------------------- importação multi-abas e relatório
{
  const { lerPlanilha, consolidarLinhas, normalizarNumero, limparLinha: limpar, lerMatriz: ler } = lib("kanban/planilha");
  const { chavePasta } = lib("kanban/pastas");
  const { importarPastas: importar, idDaPasta: idDe } = lib("server/pastas");
  const { montarRelatorio } = lib("server/relatorios");
  const { resumoPorAba, pastasEmVariasAbas, filtrarPastas, distribuicaoUnica, compararLotes } = lib("kanban/relatorios");
  const gestor = { uid: "g", nome: "Gestor" };

  // Número: sem espaço comum nem sem quebra, em maiúsculas.
  conferir("Número perde espaços e \\u00A0 e vai para maiúsculas", normalizarNumero("\u00a0 a0001\u00a0 ") === "A0001" && normalizarNumero("A0002") === "A0002");
  conferir(
    "a chave da pasta é a mesma com \\u00A0, espaços e caixa diferentes",
    chavePasta({ numero: "\u00a0A0001 ", cliente: "x", empreendimento: "", unidade: "" }) === chavePasta({ numero: "a0001", cliente: "y", empreendimento: "", unidade: "" })
  );
  conferir("o servidor também normaliza o Número que chega", limpar({ etapa: "0.01", cliente: "Ana", numero: "\u00a0a0009\u00a0" })?.numero === "A0009");

  const linha = (numero, etapa, cliente, dtEtapa, praca = "Serra") => [numero, "FASE ÚNICA", "x", "0.01", etapa, cliente, "", "VISTA DOS COLIBRIS", praca, "", "101", "Imob X", "01/10/2026", dtEtapa, "MCMV", "R$ 5.500,00", "", ""];
  const aba = (...linhas) => XLSX.utils.aoa_to_sheet([PORTAL, ...linhas]);
  const livroMulti = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livroMulti, aba(linha("A0001", "0.01", "Ana Multi", "01/12/2026"), linha("\u00a0A0002", "0.01", "Bia Multi", "02/12/2026", "Vitória")), "0.01");
  XLSX.utils.book_append_sheet(livroMulti, aba(linha("\u00a0A0001 ", "0.99", "Ana Multi", "05/12/2026")), "0.99");
  XLSX.utils.book_append_sheet(livroMulti, aba(linha("a0003", "2.05", "Caio Multi", "03/12/2026")), "2.05");
  XLSX.utils.book_append_sheet(livroMulti, XLSX.utils.aoa_to_sheet([]), "9.01");
  const bytesMulti = XLSX.write(livroMulti, { type: "buffer", bookType: "xlsx" });
  const multi = await lerArquivo({ name: "todas.xlsx", arrayBuffer: async () => bytesMulti });
  conferir("lê todas as abas, inclusive a vazia (0 linhas)", multi.abas.map((a) => `${a.nome}:${a.linhas}`).join(",") === "0.01:2,0.99:1,2.05:1,9.01:0");
  conferir("conta as linhas brutas e as pastas únicas", multi.linhasBrutas === 4 && multi.linhas.length === 3);
  const ana = multi.linhas.find((l) => l.numero === "A0001");
  conferir("a pasta em duas abas vira uma só, com a ocorrência mais recente", ana.etapa === "0.99" && ana.dataEtapa === "2026-12-05" && ana.abasPresentes.join(",") === "0.01,0.99");
  conferir("Número com \\u00A0 e minúsculas chega limpo", multi.linhas.map((l) => l.numero).join(",") === "A0001,A0002,A0003");
  conferir("pasta de uma aba só guarda só essa aba", multi.linhas.find((l) => l.numero === "A0003").abasPresentes.join(",") === "2.05");

  const empate = consolidarLinhas([
    { ...ana, etapa: "0.01", dataEtapa: "2026-12-05", abasPresentes: ["0.01"], observacao: "da primeira" },
    { ...ana, etapa: "0.99", dataEtapa: "2026-12-05", abasPresentes: ["0.99"], observacao: "da segunda" },
  ]);
  conferir("empate de data: vale a última aba", empate.linhas.length === 1 && empate.linhas[0].etapa === "0.99" && empate.repetidasEntreAbas === 1);
  const maisNova = consolidarLinhas([
    { ...ana, etapa: "0.99", dataEtapa: "2026-12-09", abasPresentes: ["0.99"] },
    { ...ana, etapa: "0.01", dataEtapa: "2026-12-01", abasPresentes: ["0.01"] },
  ]).linhas[0];
  conferir("a data mais recente vence mesmo vindo antes", maisNova.etapa === "0.99" && maisNova.abasPresentes.join(",") === "0.99,0.01");
  const histo = consolidarLinhas([
    { ...ana, etapa: "0.01", dataEtapa: null, dataHistorico: "2026-12-08", abasPresentes: ["0.01"] },
    { ...ana, etapa: "0.99", dataEtapa: null, dataHistorico: "2026-12-02", abasPresentes: ["0.99"] },
  ]).linhas[0];
  conferir("sem data da etapa, a Data histórico desempata e não é gravada", histo.etapa === "0.01" && !("dataHistorico" in histo));
  conferir("a repetição dentro da mesma aba também vira uma só", consolidarLinhas([ana, { ...ana, observacao: "outra" }]).linhas.length === 1);

  // Aba única e CSV seguem como antes.
  const livroUnico = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livroUnico, aba(linha("A0007", "0.01", "Unica", "01/12/2026")), "Planilha1");
  const unico = await lerArquivo({ name: "unica.xlsx", arrayBuffer: async () => XLSX.write(livroUnico, { type: "buffer", bookType: "xlsx" }) });
  conferir("planilha de aba única lê normalmente", unico.linhas.length === 1 && unico.abas.length === 1 && unico.linhasBrutas === 1);
  const csvDuplo = Buffer.from([PORTAL, linha("A0007", "0.01", "Csv", "01/12/2026"), linha("a0007", "0.99", "Csv", "04/12/2026")].map((l) => l.join(";")).join("\r\n"), "latin1");
  const doCsvDuplo = await lerArquivo({ name: "dupla.csv", arrayBuffer: async () => csvDuplo });
  conferir("CSV continua sem abas e junta a pasta repetida", doCsvDuplo.abas.length === 0 && doCsvDuplo.linhasBrutas === 2 && doCsvDuplo.linhas.length === 1 && doCsvDuplo.linhas[0].etapa === "0.99" && !doCsvDuplo.linhas[0].abasPresentes);
  conferir("aba sem as colunas entra com 0 e as outras seguem", lerPlanilha([{ nome: "Resumo", matriz: [["a"], ["b"]] }, { nome: "0.01", matriz: [PORTAL, linha("A1", "0.01", "Z", "01/12/2026")] }]).abas.map((a) => `${a.nome}:${a.linhas}`).join(",") === "Resumo:0,0.01:1");
  conferir("nenhuma aba reconhecida continua sendo recusada", lerPlanilha([{ nome: "x", matriz: [["a"]] }]) === null && ler([["a"]]) === null);

  // Importação: um card por pasta, o que já existia é atualizado e nada do que as pessoas escreveram se perde.
  const db = bancoDaFila();
  const idAna = idDe(ana);
  db.docs.set(`pastas_operacionais/${idAna}`, {
    ...ana,
    id: undefined,
    etapa: "0.01",
    etapaDesde: "2026-11-20T15:00:00.000Z",
    criadoEm: "2026-11-20T15:00:00.000Z",
    atualizadoEm: "2026-11-20T15:00:00.000Z",
    abasPresentes: undefined,
    historicoImportacoes: [{ dataHora: "2026-11-20T15:00:00.000Z", nomeArquivo: "velha.xlsx", etapa: "0.01", observacao: "" }],
    checklist: { documentos: ["rg"] },
    notasOperacionais: [{ id: "n1", texto: "Liguei", criadoEm: "2026-11-21T12:00:00.000Z", autorNome: "Ana" }],
    totalMensagensEnviadas: 2,
  });
  const r = await importar(db, multi.linhas, "todas.xlsx", gestor, "2026-12-06T12:00:00.000Z", { abas: multi.abas, linhasBrutas: multi.linhasBrutas });
  const pastasGravadas = [...db.docs.keys()].filter((c) => c.startsWith("pastas_operacionais/") && c.split("/").length === 2);
  conferir("sem duplicar: 3 pastas, 2 novas e 1 atualizada", pastasGravadas.length === 3 && r.novas === 2 && r.atualizadas === 1 && r.pastasUnicas === 3);
  conferir("o resultado conta abas, linhas brutas e repetidas entre abas", r.abasLidas === 4 && r.linhasBrutas === 4 && r.repetidasEntreAbas === 1);
  const atual = db.docs.get(`pastas_operacionais/${idAna}`);
  conferir("a pasta existente guarda a lista de abas e a etapa nova", atual.abasPresentes.join(",") === "0.01,0.99" && atual.etapa === "0.99");
  conferir("histórico, notas, checklist e mensagens enviadas são mantidos", atual.historicoImportacoes.length === 2 && atual.notasOperacionais.length === 1 && atual.checklist.documentos[0] === "rg" && atual.totalMensagensEnviadas === 2);
  const lote = db.docs.get(`lotes_importacao/${r.importId}`);
  conferir("o lote guarda as abas (a vazia com 0) e as contagens", lote.abas.find((a) => a.nome === "9.01").linhas === 0 && lote.abas.length === 4 && lote.totalLinhas === 4 && lote.pastasUnicas === 3 && lote.repetidasEntreAbas === 1);
  const bruto = await importar(db, [{ ...ana, abasPresentes: ["0.01"], etapa: "0.01", dataEtapa: "2026-12-01" }, { ...ana, abasPresentes: ["2.05"], etapa: "2.05", dataEtapa: "2026-12-07" }], "bruto.xlsx", gestor, "2026-12-07T12:00:00.000Z");
  conferir("o servidor também junta as repetidas se vierem soltas", bruto.pastasUnicas === 1 && bruto.repetidasEntreAbas === 1 && db.docs.get(`pastas_operacionais/${idAna}`).abasPresentes.join(",") === "0.01,2.05");
  await importar(db, [{ ...ana, abasPresentes: ["0.99"] }], "csv.csv", gestor, "2026-12-07T13:00:00.000Z");
  conferir("lote antigo, sem abas, é registrado sem o detalhe", !("abas" in db.docs.get(`lotes_importacao/${bruto.importId}`)) && !("abas" in [...db.docs].filter(([c]) => c.startsWith("lotes_importacao/")).at(-1)[1]));

  // Relatório.
  const db2 = bancoDaFila();
  const lote1 = await importar(db2, multi.linhas, "todas.xlsx", gestor, "2026-12-06T12:00:00.000Z", { abas: multi.abas, linhasBrutas: multi.linhasBrutas });
  const segunda = [
    { ...multi.linhas.find((l) => l.numero === "A0001"), abasPresentes: ["0.99"] },
    { ...multi.linhas.find((l) => l.numero === "A0002"), etapa: "0.04", dataEtapa: "2026-12-09", abasPresentes: ["0.04"] },
    { ...multi.linhas.find((l) => l.numero === "A0003"), numero: "A0004", cliente: "Duda Multi", abasPresentes: ["2.05"] },
  ];
  const lote2 = await importar(db2, segunda, "segunda.xlsx", gestor, "2026-12-12T12:00:00.000Z", { abas: [{ nome: "0.99", linhas: 1 }, { nome: "0.04", linhas: 1 }, { nome: "2.05", linhas: 1 }], linhasBrutas: 3 });
  const dados = await montarRelatorio(db2);
  conferir("o relatório traz os lotes do mais novo para o mais antigo e todas as pastas", dados.lotes.map((l) => l.importId).join(",") === [lote2.importId, lote1.importId].join(",") && dados.pastas.length === 4);
  const dadosLote1 = dados.lotes.find((l) => l.importId === lote1.importId);
  const porAba = resumoPorAba(dadosLote1, dados.pastas);
  const linhaDa = (nome) => porAba.find((a) => a.aba === nome);
  conferir("resumo por aba: todas as abas, a vazia com 0", porAba.map((a) => a.aba).join(",") === "0.01,0.99,2.05,9.01" && linhaDa("9.01").linhas === 0 && linhaDa("9.01").pastas === 0 && linhaDa("9.01").permanecem === 0);
  conferir("resumo por aba: quantas permanecem e quantas já andaram", linhaDa("0.01").linhas === 2 && linhaDa("0.01").pastas === 2 && linhaDa("0.01").permanecem === 0 && linhaDa("0.01").jaEmOutra === 2 && linhaDa("0.99").permanecem === 1 && linhaDa("2.05").permanecem === 1 && linhaDa("2.05").jaEmOutra === 0);
  const varias = pastasEmVariasAbas(dados.pastas);
  conferir("depois de um arquivo que trouxe cada pasta numa aba só, ninguém aparece em várias", varias.length === 0);
  const emVarias = pastasEmVariasAbas(dados.pastas.map((p) => (p.numero === "A0001" ? { ...p, abasPresentes: ["0.01", "0.99"], praca: "Serra", responsavel: "Paulo" } : p)));
  conferir("tabela nominal: número, proponente, praça, empreendimento, abas e etapa atual", emVarias.length === 1 && emVarias[0].numero === "A0001" && emVarias[0].cliente === "Ana Multi" && emVarias[0].empreendimento === "VISTA DOS COLIBRIS" && emVarias[0].abas.join(",") === "0.01,0.99" && emVarias[0].etapaAtual === "0.99");
  conferir("filtros por aba, praça e responsável", filtrarPastas(emVarias, { aba: "0.99" }).length === 1 && filtrarPastas(emVarias, { aba: "2.05" }).length === 0 && filtrarPastas(emVarias, { praca: "Serra", responsavel: "Paulo" }).length === 1 && filtrarPastas(emVarias, { responsavel: "Outro" }).length === 0);
  const unica = distribuicaoUnica(dados.pastas);
  const soma = (l) => l.reduce((n, c) => n + c.total, 0);
  conferir("distribuição única: cada pasta conta uma vez em etapa, cidade e responsável", unica.total === 4 && soma(unica.porEtapa) === 4 && soma(unica.porCidade) === 4 && soma(unica.porResponsavel) === 4);
  const comp = compararLotes(dados.pastas, lote1.importId, lote2.importId);
  conferir(
    "comparativo entre lotes: novas, mudaram de etapa, saíram e mantidas",
    comp.novas.map((m) => m.numero).join(",") === "A0004" && comp.mudaramDeEtapa.map((m) => `${m.numero}:${m.de}>${m.para}`).join(",") === "A0002:0.01>0.04" && comp.sairam.map((m) => m.numero).join(",") === "A0003" && comp.mantidas === 1
  );
}

console.log(falhas ? `${falhas} FALHA(S) de ${total}` : `TUDO OK (${total} verificações)`);
process.exit(falhas ? 1 : 0);
