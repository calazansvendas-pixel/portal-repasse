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
const { regraPadrao, montarPainel, lerDadosRegra, resumirMudancas } = lib("etapas/regras");
const { rotearPasta, montarMensagem, aplicarLigacao } = lib("services/taskRouter");

conferir("26 etapas, sem código repetido", ETAPAS_26.length === 26 && new Set(ETAPAS_26.map((e) => e.codigo)).size === 26);
conferir("painel sem nada salvo tem 26 cards", montarPainel([]).length === 26);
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
    for (const [chave, v] of Object.entries(d)) {
      // "checklist.documentos" mexe dentro do mapa, como no Firestore.
      const partes = chave.split(".");
      const k = partes.pop();
      const alvo = partes.reduce((o, p) => (o[p] = { ...o[p] }), novo);
      const tipo = v?.constructor?.name;
      if (tipo === "DeleteTransform") delete alvo[k];
      else if (tipo === "ArrayRemoveTransform") alvo[k] = (alvo[k] ?? []).filter((x) => !v.elements.includes(x));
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
    collection: (sub) => ({ doc: (id) => ref(`${caminho}/${sub}/${id ?? ++n}`) }),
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
      get: async () => ({
        docs:
          nome === "users"
            ? [{ id: "uid-paulo", data: () => ({ nome: "Paulo Fianco", ativo: true }) }]
            : [...docs].filter(([c]) => c.split("/").length === 2 && c.startsWith(`${nome}/`)).map(([c, d]) => ({ id: c.split("/")[1], data: () => d })),
      }),
    }),
    getAll: async (...refs) => Promise.all(refs.map((r) => r.get())),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d), update: (r, d) => r.update(d), delete: (r) => r.delete() }),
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
const manual = { codigo: "0.07", acao: "regra do gestor", praca: "", produto: "", colaboradorId: "", colaboradorNome: "", cargo: "assistente", mensagens: {} };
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
const { mensagensSugeridas } = lib("etapas/mensagens");
const { listarRegras } = lib("server/etapas");
conferir("nenhuma sugestão cola a observação", ETAPAS_26.every((e) => !/\{observacao\}|abaixo/.test(Object.values(mensagensSugeridas(e.codigo)).join())));
const pedir = card({ etapa: "0.01", observacao: "Recado interno da equipe", motivo: "", historicoImportacoes: [], checklist: { documentos: ["renda"] } });
const padrao = mensagemDaPasta(regraPadrao("0.01"), pedir);
conferir("pendentes em tópicos, antes da pergunta final", padrao.includes("• Carteira de Trabalho") && !padrao.includes("• Comprovante de Renda") && !padrao.includes("Recado interno") && !padrao.includes("Conferir cadastro") && padrao.endsWith("virar a pasta para 0.99?"));
const marcadosTodos = mensagemDaPasta(regraPadrao("0.01"), pedir, { documentos: { pendentes: [], concluidos: ["x"] } });
conferir("tudo marcado: conferência ok, sem pedir documento", marcadosTodos.includes("está ok") && !marcadosTodos.includes("•") && !marcadosTodos.includes("faltam"));
const antigaComBloco = { ...regraPadrao("0.01"), mensagens: { padrao: "Olá! Texto do gestor.\n\nObservação:\n{observacao}" } };
const doGestor = mensagemDaPasta(antigaComBloco, pedir);
conferir("regra gravada com o bloco também sai sem ele", !doGestor.includes("Recado") && !doGestor.includes("Observação") && doGestor.startsWith("Olá! Texto do gestor.") && doGestor.endsWith("darmos andamento?"));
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
conferir("checklist separa pendentes e concluídos pelo que está gravado", gravado.documentos.concluidos.join() === "Comprovante de Renda" && gravado.documentos.pendentes.length === DOCUMENTOS_BASICOS.length - 1 && gravado.passos.pendentes.length === 3);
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
conferir("IA recebe regra, próxima etapa, checklist, observação e anotações", enviado.regraDaEtapa.includes("0.99") && enviado.proximaEtapa.startsWith("0.99") && enviado.documentos.concluidos.join() === "Comprovante de Renda" && enviado.passos.pendentes.length === 3 && enviado.observacaoDaPlanilha.includes("viaja sexta") && enviado.anotacoesInternas.length === 1 && enviado.documentosConferidos === false);
conferir("CPF e telefone escritos no texto não vão para a IA", !JSON.stringify(enviado).includes("123.456") && !JSON.stringify(enviado).includes("99999-8888"));
conferir("documento pendente que a IA esquecer entra na lista", comIa.origem === "ia" && gravado.documentos.pendentes.slice(1).every((d) => comIa.mensagem.includes("• " + d)) && !comIa.mensagem.includes("• Comprovante de Renda") && comIa.mensagem.split("• ").length === gravado.documentos.pendentes.length + 1 && comIa.mensagem.endsWith("Consegue enviar?"));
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
conferir("frase sobre o que já consta não chega ao corretor", !/já consta|anexou|[Rr]ecebemos|alteração de dados/.test(soFalta.mensagem) && soFalta.mensagem.startsWith("Conferimos a pasta") === false && soFalta.mensagem.includes("Conferimos a pasta no Portal.") && soFalta.mensagem.endsWith("virar a pasta para 0.99?"));
conferir("item já anexado sai da lista e vira conferência interna", !soFalta.mensagem.includes("Ficha da Morar") && soFalta.mensagem.includes("• Documento de identificação com foto") && soFalta.orientacao[0].includes("FICHACADASTRAL.pdf"));
conferir("com anexo a conferir, a ação é uma linha só e enxuta", soFalta.orientacao.join() === "Conferir FICHACADASTRAL.pdf no Portal e marcar no checklist antes de cobrar o restante.");
responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [], fechamento: "Consegue enviar?", orientacao: ["Cobrar do corretor os documentos pendentes listados.", "Acompanhar o envio para concluir a conferência inicial.", "Orientar a virar a pasta para 0.99 após a inclusão dos arquivos."] });
const cliche = await gerarComIA({ ...comAnexo, observacao: "Segue para conferência" }, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: semAnexo });
conferir("frases de preenchimento saem e fica o que falta no card", cliche.orientacao.join() === "Cobrar: Ficha da Morar; Documento de Identificação.");
responder({ abertura: "Olá! Conferimos o cadastro.", topicos: [], fechamento: "Consegue enviar?", orientacao: ["Conferir a DARF.", "Ligar ao banco.", "Atualizar o sinal.", "Registrar nota."] });
const longa = await gerarComIA({ ...comAnexo, observacao: "Segue para conferência" }, regraPadrao("0.01"), false, { mensagem: "reserva", resumo: [] }, { checklist: semAnexo });
conferir("ação específica fica, em no máximo três linhas", longa.orientacao.join("|") === "Conferir a DARF.|Ligar ao banco.|Atualizar o sinal.");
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
const { acaoASeguir, estadoDaMensagem } = lib("kanban/pastas");
conferir("com texto da IA, mostra o texto", acaoASeguir(["Conferir a DARF."], 3)[0] === "Conferir a DARF.");
conferir("texto antigo gravado no card perde as frases genéricas", acaoASeguir(["Cobrar do corretor os documentos pendentes listados.", "Conferir a DARF."], 2).join() === "Conferir a DARF.");
conferir("sem texto da IA, o bloco nunca fica vazio", acaoASeguir(undefined, 0).length === 1 && acaoASeguir([], 1)[0].includes("o item pendente") && acaoASeguir([], 3)[0].includes("os 3 itens"));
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
const preparo1 = await processarFila(comIA, fila1, autor, falsa);
const feito = cardIA(um);
conferir("card processado chega pronto", preparo1.preparadas === 2 && feito.mensagemSugeridaIA === "Mensagem para Ia Um" && feito.orientacaoIA[0] === "Conferir a DARF." && !feito.iaPendente);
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
const igual = await gerarParaCard(comIA, lerDois(), contextoIA, {}, falsa);
conferir("gerar sem mudança reaproveita sem chamar a IA", igual.reutilizada && chamadas === 0);
await gerarParaCard(comIA, lerDois(), contextoIA, { forcar: true }, falsa);
await adicionarNota(comIA, idDaPasta(dois), "Cliente envia sexta", autor);
await gerarParaCard(comIA, lerDois(), contextoIA, {}, falsa);
conferir("forçar ou anotar algo gera de novo", chamadas === 2);

const caida = async (p, regra, falou, reserva) => ({ ...reserva, origem: "regras" });
const tres = { ...um, cliente: "Ia Tres" };
const fila5 = await importarIA([tres], 5);
for (let i = 0; i < 3; i++) await processarFila(comIA, fila5, autor, caida);
conferir("IA fora do ar não trava: após 3 falhas fica com as regras", !cardIA(tres).iaPendente && cardIA(tres).iaFalhou && !cardIA(tres).mensagemSugeridaIA && (await importarIA([tres], 6)).length === 1);
const cheia = await processarFila(comIA, [idDaPasta(tres)], autor, async (p, r, f, reserva) => ({ ...reserva, origem: "regras", limite: true }));
conferir("limite de chamadas mantém o card na fila sem contar tentativa", cheia.limite && cheia.repetir.length === 1 && cardIA(tres).iaPendente.tentativas === 0);

const lote7 = await importarPastas(comIA, [{ ...dois, observacao: "Apresentar certidão negativa" }], "ia7.xlsx", autor, "2026-12-07T12:00:00.000Z");
await processarFila(comIA, lote7.pendentesIA, autor, async (p, r, f, reserva) => ({ ...reserva, mensagem: "nova", origem: "ia", documentos: ["Laudo médico"] }));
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
const { sugerirRegra } = lib("server/ia");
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
const pedido = { codigo: "3.07", cargo: "analista", acao: "Conferir o lançamento. CPF 123.456.789-09", proximaEtapa: "3.90", seNaoContinuar: "" };
delete process.env.GEMINI_API_KEY;
conferir("sem chave, não sugere", (await sugerirRegra(pedido)).status === 503);
process.env.GEMINI_API_KEY = "chave-de-teste";
console.error = () => {};
devolver({ orientacao: ["Conferir o lançamento."], mensagens: { lancamento: "Olá! {cliente} em análise.", ajuste: "Olá! Ajuste em {cliente}." } });
const boa = await sugerirRegra(pedido);
const envio = JSON.parse(corpo.contents[0].parts[0].text);
conferir("sugestão sai da regra do gestor, com os dois modos da 3.07", boa.sugestaoIA === "• Conferir o lançamento." && boa.mensagens.ajuste === "Olá! Ajuste em {cliente}." && envio.regraDoGestor.startsWith("Conferir o lançamento") && envio.proximaEtapa.startsWith("3.90") && !envio.regraDoGestor.includes("123.456"));
devolver({ orientacao: ["x"], mensagens: { lancamento: "Olá! {telefone}", ajuste: "Olá!" } });
conferir("modelo com campo desconhecido é recusado", (await sugerirRegra(pedido)).status === 502);
devolver({}, 429);
conferir("IA ocupada avisa para tentar depois", (await sugerirRegra(pedido)).status === 429);

devolver({ abertura: "Olá! x", topicos: [{ id: "D1", texto: "DARF" }], fechamento: "Consegue enviar?" });
const voltou = card({ etapa: "1.17", observacao: "Apresentar DARF", motivo: "", historicoImportacoes: [h(1, "1.17"), h(2, "0.99"), h(3, "1.17", "Apresentar DARF")] });
const msg = await gerarComIA(voltou, { ...regraPadrao("1.17"), acao: "Regra escrita pelo gestor" }, false, { mensagem: "reserva", resumo: [] });
const dados = JSON.parse(corpo.contents[0].parts[0].text);
conferir("o card envia regra do gestor, histórico e que a pasta voltou", dados.regraDaEtapa === "Regra escrita pelo gestor" && dados.situacaoDaEntrada.tipo === "retornou" && dados.situacaoDaEntrada.trajetoria.length === 3 && dados.historico.length === 3 && corpo.systemInstruction.parts[0].text.includes("MOMENTO ATUAL"));
conferir("retorno não usa a abertura de primeira entrada", msg.origem === "ia" && !msg.mensagem.includes("Conferimos o cadastro"));
const tres = { checklist: { documentos: { pendentes: ["DARF", "Extrato de FGTS", "Carteira de Trabalho"], concluidos: [] }, passos: { pendentes: [], concluidos: [] } } };
const focada = await gerarComIA(voltou, regraPadrao("1.17"), false, { mensagem: "reserva", resumo: [] }, tres);
conferir("no retorno com motivo, o resto do checklist não é cobrado de novo", focada.mensagem.includes("• DARF") && !focada.mensagem.includes("FGTS") && !focada.mensagem.includes("Carteira") && focada.orientacao.some((o) => o.includes("sem marcação")));
const semMotivo = await gerarComIA({ ...voltou, observacao: "" }, regraPadrao("1.17"), false, { mensagem: "reserva", resumo: [] }, tres);
conferir("retorno sem motivo registrado mantém o checklist", semMotivo.mensagem.includes("Extrato de FGTS") && semMotivo.mensagem.includes("Carteira de Trabalho"));
console.error = erroAntes;
globalThis.fetch = fetchAntes;
delete process.env.GEMINI_API_KEY;

const volta = bancoDaFila();
const linha = { ...base, cliente: "Vai e Volta", etapa: "1.17", observacao: "Apresentar DARF", motivo: "", dataEtapa: null };
const lido = () => volta.docs.get(`pastas_operacionais/${idDaPasta(linha)}`);
await importarPastas(volta, [linha], "v1.xlsx", autor, "2026-12-01T12:00:00.000Z");
await processarFila(volta, [idDaPasta(linha)], autor, async (p, rg, f, reserva) => ({ ...reserva, mensagem: "antiga", origem: "ia" }));
await importarPastas(volta, [{ ...linha, etapa: "3.99" }], "v2.xlsx", autor, "2026-12-02T12:00:00.000Z");
const v3 = await importarPastas(volta, [linha], "v3.xlsx", autor, "2026-12-03T12:00:00.000Z");
let chamou = 0;
await processarFila(volta, v3.pendentesIA, autor, async (p, rg, f, reserva) => (chamou++, { ...reserva, mensagem: "nova", origem: "ia" }));
conferir("voltar com o mesmo texto gera de novo, sem a mensagem antiga", v3.pendentesIA.length === 1 && chamou === 1 && lido().mensagemSugeridaIA === "nova");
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

console.log(falhas ? `${falhas} FALHA(S) de ${total}` : `TUDO OK (${total} verificações)`);
process.exit(falhas ? 1 : 0);
