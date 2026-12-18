// Pastas do Kanban no Firestore. Só o servidor (Admin SDK) lê e grava.
// Importar nunca apaga nada: cada planilha acrescenta uma entrada ao histórico da pasta.
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { etapaDoCatalogo, registrarEtapas, type EtapaExtra } from "@/lib/etapas/catalogo";
import { COLECAO_REGRAS, ORIGEM_SUGERIDA, regraPadrao, responsavelDaEtapa } from "@/lib/etapas/regras";
import { carregarDocumentosBasicos } from "@/lib/server/documentosBasicos";
import { resumirEnvios } from "@/lib/server/mensagensEnviadas";
import { listarRegras } from "@/lib/server/etapas";
import { COLECAO_PASTAS, chaveChecklist, chavePasta, type Importacao, type PastaOperacional } from "@/lib/kanban/pastas";
import { chave, documentosDaPasta, idDoExtra, type ItemEspecifico } from "@/lib/kanban/documentos";
import {
  COLECAO_LOTES,
  aplicarLinha,
  estadoDaPasta,
  reverterPasta,
  type LoteImportacao,
  type PastaComNotas,
  type ResumoExclusao,
  type Selecionada,
} from "@/lib/kanban/lotes";
import { consolidarLinhas, type LinhaImportada, type ResumoDaAba } from "@/lib/kanban/planilha";
import { motivoDaNovidade, motivoDoRetorno } from "@/lib/kanban/espera";
import { decidirIA, hashConteudo } from "@/lib/kanban/iaCard";
import { dispararPorDias } from "@/lib/server/gatilhoDias";
import { encerrarLotesDentroDoLimite, lerEstados } from "@/lib/server/lotesVolume";
import { camposDeRetorno, eventoDeRetorno } from "@/lib/server/operacao";
import { registrarEventos, type Autor, type EventoPendente } from "@/lib/server/auditoria";
import { normalize } from "@/lib/utils/texto";

export interface ResumoImportacao {
  importId: string;
  novas: number;
  atualizadas: number;
  mudaramDeEtapa: number;
  regrasSugeridas: string[];
  /** Cards com novidade, marcados para a IA preparar. */
  pendentesIA: string[];
  /** Abas do arquivo (0 em CSV), linhas aproveitadas, pastas diferentes e as que estavam em mais de uma aba. */
  abasLidas: number;
  linhasBrutas: number;
  pastasUnicas: number;
  repetidasEntreAbas: number;
}

/** O que a leitura do arquivo contou antes de juntar as pastas repetidas. */
export interface ContagemDaLeitura {
  abas?: ResumoDaAba[];
  linhasBrutas?: number;
}

export const idDaPasta = (linha: LinhaImportada) => createHash("sha256").update(chavePasta(linha)).digest("hex").slice(0, 40);

export async function listarPastas(db: Firestore): Promise<PastaOperacional[]> {
  const snap = await db.collection(COLECAO_PASTAS).get();
  return snap.docs.map((d) => {
    // As cópias usadas só para desfazer um lote não precisam ir para a tela.
    const { estadoBase: _, historicoImportacoes, ...pasta } = d.data() as PastaOperacional;
    return resumirEnvios({ ...pasta, id: d.id, historicoImportacoes: historicoImportacoes.map(({ linha: _linha, ...h }) => h) });
  });
}

// A mesma pasta repetida no arquivo (na mesma aba ou em abas diferentes) vira uma só: vale a ocorrência
// de data mais recente e `abasPresentes` guarda todas as abas por onde ela passou.
const semRepetidas = (linhas: LinhaImportada[]) => {
  const { linhas: unicas, repetidasEntreAbas } = consolidarLinhas(linhas);
  return { unicas: unicas.map((l) => [idDaPasta(l), l] as [string, LinhaImportada]), repetidasEntreAbas };
};

export interface ItemPrevia {
  linha: LinhaImportada;
  situacao: "nova" | "mudou" | "mesma";
  /** Etapa em que a pasta está hoje; null quando é nova. */
  etapaAnterior: string | null;
}

/** As etapas da planilha que não estão no catálogo nem nas regras salvas. Só lê. */
export async function etapasNovas(db: Firestore, linhas: LinhaImportada[]): Promise<EtapaExtra[]> {
  await listarRegras(db);
  const novas = new Map<string, string>();
  for (const l of linhas) if (l.etapaNome && !etapaDoCatalogo(l.etapa)) novas.set(l.etapa, l.etapaNome);
  return [...novas].map(([codigo, nome]) => ({ codigo, nome }));
}

/** Compara a planilha com o que já está no banco. Só lê. */
export async function conferirImportacao(db: Firestore, linhas: LinhaImportada[]): Promise<ItemPrevia[]> {
  const { unicas } = semRepetidas(linhas);
  const colecao = db.collection(COLECAO_PASTAS);
  const itens: ItemPrevia[] = [];
  for (let i = 0; i < unicas.length; i += 300) {
    const grupo = unicas.slice(i, i + 300);
    const existentes = await db.getAll(...grupo.map(([id]) => colecao.doc(id)));
    grupo.forEach(([, linha], j) => {
      const etapaAnterior = existentes[j].exists ? (existentes[j].data() as PastaOperacional).etapa : null;
      itens.push({ linha, etapaAnterior, situacao: etapaAnterior === null ? "nova" : etapaAnterior === linha.etapa ? "mesma" : "mudou" });
    });
  }
  return itens;
}

export async function importarPastas(
  db: Firestore,
  linhas: LinhaImportada[],
  nomeArquivo: string,
  autor: Autor,
  agora: string,
  leitura: ContagemDaLeitura = {}
): Promise<ResumoImportacao> {
  const { unicas, repetidasEntreAbas } = semRepetidas(linhas);
  const importId = `${agora.replace(/\D/g, "").slice(0, 14)}-${randomBytes(4).toString("hex")}`;
  // A contagem de linhas vem do navegador: nunca é menor que o que chegou.
  const linhasBrutas = Math.max(leitura.linhasBrutas ?? 0, linhas.length);
  const resumo: ResumoImportacao = {
    importId,
    novas: 0,
    atualizadas: 0,
    mudaramDeEtapa: 0,
    regrasSugeridas: [],
    pendentesIA: [],
    abasLidas: leitura.abas?.length ?? 0,
    linhasBrutas,
    pastasUnicas: unicas.length,
    repetidasEntreAbas,
  };
  const colecao = db.collection(COLECAO_PASTAS);
  // O lote é registrado antes das pastas: se a gravação parar no meio, ele ainda pode ser excluído.
  const refLote = db.collection(COLECAO_LOTES).doc(importId);
  const registro: LoteImportacao = {
    importId,
    nomeArquivo,
    dataHoraImportacao: agora,
    importadoPorNome: autor.nome ?? "",
    totalLinhas: linhasBrutas,
    pastasCriadas: 0,
    pastasAtualizadas: 0,
    ...(leitura.abas?.length ? { abas: leitura.abas } : {}),
    ...(leitura.abas?.length ? { linhasBrutas, pastasUnicas: unicas.length, repetidasEntreAbas } : {}),
  };
  await refLote.set(registro);
  // A regra de uma etapa nova é gravada antes das pastas: nenhuma fica numa etapa sem cadastro.
  const novas = await etapasNovas(db, linhas);
  if (novas.length) resumo.regrasSugeridas = await gravarRegrasSugeridas(db, novas.map((n) => n.codigo), autor, agora, novas);
  // Só entra no log o que foi mesmo gravado; o `finally` registra também uma importação que parou no meio.
  const eventos: EventoPendente[] = [];

  try {
  for (let i = 0; i < unicas.length; i += 300) {
    const grupo = unicas.slice(i, i + 300);
    const existentes = await db.getAll(...grupo.map(([id]) => colecao.doc(id)));
    const lote = db.batch();
    const doGrupo: EventoPendente[] = [];
    const paraIA: string[] = [];
    const pedidoIA = (linha: LinhaImportada) => ({ hash: hashConteudo(linha), importId, tentativas: 0 });
    grupo.forEach(([id, linha], j) => {
      const ref = colecao.doc(id);
      const antes = existentes[j].exists ? (existentes[j].data() as PastaOperacional) : null;
      const observacao = [linha.motivo && `Motivo: ${linha.motivo}`, linha.observacao].filter(Boolean).join(" · ");
      const entrada: Importacao = { dataHora: agora, nomeArquivo, etapa: linha.etapa, observacao, importId, porNome: autor.nome ?? "", linha };
      if (!antes) {
        resumo.novas++;
        // `create` nunca sobrescreve uma pasta que já exista.
        const precisa = decidirIA(null, linha) === "processar";
        if (precisa) paraIA.push(id);
        const nova = {
          ...aplicarLinha(null, linha, agora),
          criadoEm: agora,
          importIdOrigem: importId,
          historicoImportacoes: [entrada],
          ...(precisa ? { iaPendente: pedidoIA(linha) } : {}),
        };
        lote.create(ref, nova);
        doGrupo.push({ tipo: "IMPORTACAO_CRIADA", pasta: { ...nova, id }, detalhes: { importId, nomeArquivo } });
        return;
      }
      resumo.atualizadas++;
      if (antes.etapa !== linha.etapa) resumo.mudaramDeEtapa++;
      // Pasta de antes do registro de lotes: guarda como ela estava, para poder voltar.
      const semFoto = !antes.estadoBase && antes.historicoImportacoes.some((h) => !h.linha);
      const estado = aplicarLinha(estadoDaPasta(antes), linha, agora);
      const anterior = { ...antes, id };
      const depois = { ...antes, ...estado, id };
      const mudou = antes.etapa !== linha.etapa;
      doGrupo.push({ tipo: "IMPORTACAO_ATUALIZADA", pasta: depois, detalhes: { importId, nomeArquivo, mudouEtapa: mudou } });
      if (mudou) {
        doGrupo.push({ tipo: "ETAPA_ALTERADA", pasta: depois, antes: anterior, detalhes: { importId, etapaAnterior: antes.etapa, etapaNova: linha.etapa } });
      }
      // Aguardando: etapa ou texto novo (ou prazo vencido) devolve a pasta à fila.
      // Concluída: etapa ou texto novo pede ação de novo.
      const retorno = motivoDoRetorno(antes, linha, agora) ?? (antes.conclusao ? motivoDaNovidade(antes, linha) : null);
      if (retorno) doGrupo.push(eventoDeRetorno(anterior, retorno, { importId }));
      // Só com novidade: card repetido ou parado em "Aguardando" não gasta chamada.
      const decisao = decidirIA(antes, linha, antes.statusOperacional === "AGUARDANDO" && !retorno);
      if (decisao === "processar") paraIA.push(id);
      lote.update(ref, {
        ...estado,
        ...(antes.etapa !== linha.etapa ? { iaMeta: FieldValue.delete(), mensagemSugeridaIA: FieldValue.delete(), orientacaoIA: FieldValue.delete() } : {}),
        ...(decisao === "processar" ? { iaPendente: pedidoIA(linha) } : decisao === "repetido" ? {} : { iaPendente: FieldValue.delete() }),
        ...(retorno ? camposDeRetorno(retorno, agora) : {}),
        ...(semFoto ? { estadoBase: estadoDaPasta(antes) } : {}),
        historicoImportacoes: FieldValue.arrayUnion(entrada),
      });
    });
    await lote.commit();
    eventos.push(...doGrupo);
    resumo.pendentesIA.push(...paraIA);
  }
  await refLote.update({ pastasCriadas: resumo.novas, pastasAtualizadas: resumo.atualizadas });

  resumo.regrasSugeridas.push(...(await gravarRegrasSugeridas(db, [...new Set(unicas.map(([, l]) => l.etapa))], autor, agora)));
  resumo.regrasSugeridas.sort();
  // Pasta que já chega com os dias da meta (ou completou enquanto esperava) é acionada já.
  try {
    await dispararPorDias(db, await listarPastas(db), agora);
  } catch (e) {
    console.error("[importacao] alerta de dias:", e);
  }
  // Lote que caiu para dentro do limite é encerrado já; se falhar, a fila refaz ao abrir.
  try {
    const estados = await lerEstados(db);
    if (Object.keys(estados).length) await encerrarLotesDentroDoLimite(db, await listarPastas(db), estados, agora);
  } catch (e) {
    console.error("[importacao] alertas de lote:", e);
  }
  } finally {
    // Depois das regras sugeridas: a responsável já é a que passa a valer para a pasta.
    await registrarEventos(db, autor, eventos);
  }
  return resumo;
}

/** Da planilha mais recente para a mais antiga. */
export async function listarLotes(db: Firestore): Promise<LoteImportacao[]> {
  const snap = await db.collection(COLECAO_LOTES).get();
  return snap.docs.map((d) => d.data() as LoteImportacao).sort((a, b) => b.dataHoraImportacao.localeCompare(a.dataHoraImportacao));
}

const pastasDoLote = async (db: Firestore, importId: string) =>
  (await db.collection(COLECAO_PASTAS).get()).docs.filter((d) => (d.data() as PastaOperacional).historicoImportacoes.some((h) => h.importId === importId));

/** Os cards com nota que a exclusão do lote alcança. Só lê. null = lote não existe. */
export async function conferirExclusao(db: Firestore, importId: string): Promise<PastaComNotas[] | null> {
  if (!(await db.collection(COLECAO_LOTES).doc(importId).get()).exists) return null;
  return (await pastasDoLote(db, importId))
    .flatMap((d) => {
      const pasta = d.data() as PastaOperacional;
      const notas = pasta.notasOperacionais?.length ?? 0;
      if (!notas) return [];
      const volta = reverterPasta(pasta, importId);
      const etapaRestaurada = volta?.tipo === "restaurar" ? volta.estado.etapa : null;
      return [{ id: d.id, numero: pasta.numero ?? "", cliente: pasta.cliente, etapa: pasta.etapa, notas, etapaRestaurada }];
    })
    .sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

/**
 * Desfaz só o que o lote fez: remove os cards que só existiam por causa dele e devolve os demais ao
 * estado anterior, sem tocar no checklist nem nas notas. Card com nota só é apagado se vier em
 * `selecionadas`. Quem fica e estava aguardando volta para a fila ativa.
 * Pode ser repetida se parar no meio. null = lote não existe.
 */
export async function excluirLote(
  db: Firestore,
  importId: string,
  autor: Autor,
  selecionadas: Selecionada[] = [],
  agora = new Date().toISOString()
): Promise<ResumoExclusao | null> {
  const refLote = db.collection(COLECAO_LOTES).doc(importId);
  const registro = await refLote.get();
  if (!registro.exists) return null;
  const { nomeArquivo = "" } = registro.data() as Partial<LoteImportacao>;
  const afetadas = await pastasDoLote(db, importId);
  const notasVistas = new Map(selecionadas.map((s) => [s.id, s.notas]));
  const resumo: ResumoExclusao = { removidas: 0, restauradas: 0, preservadas: 0, retornadas: 0, protegidas: 0 };

  for (let i = 0; i < afetadas.length; i += 20) {
    const eventos: EventoPendente[] = [];
    const feitos = await Promise.allSettled(
      afetadas.slice(i, i + 20).map(async (d) => {
        const ref = db.collection(COLECAO_PASTAS).doc(d.id);
        // Relê dentro da transação: outra importação ou marcação pode ter acontecido agora.
        const feito = await db.runTransaction(async (t) => {
          const atual = await t.get(ref);
          const volta = atual.exists ? reverterPasta(atual.data() as PastaOperacional, importId) : null;
          if (!volta) return null;
          const antes = { ...(atual.data() as PastaOperacional), id: d.id };
          const notas = antes.notasOperacionais?.length ?? 0;
          const marcada = notas > 0 && notasVistas.has(d.id);
          // Nota escrita depois da conferência: o administrador não a viu, então o card fica.
          const apagarComNotas = marcada && notasVistas.get(d.id) === notas;
          const tipo = apagarComNotas ? ("remover" as const) : volta.tipo;
          const retorno = tipo !== "remover" && antes.statusOperacional === "AGUARDANDO";
          // `notasOperacionais` nunca entra numa atualização: fica exatamente como estava.
          const espera = retorno ? camposDeRetorno("LOTE_EXCLUIDO", agora) : {};
          // Itens que a IA criou por causa deste lote saem junto, salvo os já marcados.
          const marcados = new Set(antes.checklist?.documentos ?? []);
          const itens = antes.documentosEspecificos ?? [];
          const ficam = itens.filter((i) => i.importId !== importId || marcados.has(i.id));
          const semIA = { iaPendente: FieldValue.delete(), ...(ficam.length < itens.length ? { documentosEspecificos: ficam } : {}) };
          if (tipo === "remover") t.delete(ref);
          else if (volta.tipo === "restaurar") {
            t.update(ref, {
              ...volta.estado,
              ...espera,
              ...semIA,
              criadoEm: volta.criadoEm,
              importIdOrigem: volta.importIdOrigem ?? FieldValue.delete(),
              historicoImportacoes: volta.historico,
            });
          } else t.update(ref, { ...espera, ...semIA, historicoImportacoes: [], importIdOrigem: FieldValue.delete() });
          const depois = volta.tipo === "restaurar" && tipo !== "remover" ? { ...antes, ...volta.estado } : antes;
          return { tipo, antes, depois, notas, retorno, protegida: marcada && !apagarComNotas };
        });
        if (!feito) return;
        const { tipo, antes, depois, notas, retorno, protegida } = feito;
        const resultado = ({ remover: "removida", restaurar: "restaurada", preservar: "preservada" } as const)[tipo];
        resumo[`${resultado}s`]++;
        if (protegida) resumo.protegidas++;
        if (retorno) {
          resumo.retornadas++;
          eventos.push(eventoDeRetorno(depois, "LOTE_EXCLUIDO", { importId }));
        }
        eventos.push({
          tipo: "LOTE_EXCLUIDO",
          pasta: antes,
          detalhes: {
            importId,
            nomeArquivo,
            resultado,
            etapaAnterior: antes.etapa,
            etapaNova: tipo === "remover" ? null : depois.etapa,
            notas,
          },
        });
      })
    );
    await registrarEventos(db, autor, eventos);
    const falha = feitos.find((f) => f.status === "rejected");
    if (falha) throw falha.reason;
  }
  await refLote.delete();
  return resumo;
}

/** Grava a política oficial das etapas que ainda não têm nada salvo. O que já existe não é tocado. */
async function gravarRegrasSugeridas(db: Firestore, codigos: string[], autor: Autor, agora: string, novas: EtapaExtra[] = []): Promise<string[]> {
  const colecao = db.collection(COLECAO_REGRAS);
  const existentes = await db.getAll(...codigos.map((c) => colecao.doc(c)));
  const nomes = new Map(novas.map((n) => [n.codigo, n.nome]));
  // Uma etapa nova excluída antes volta a ser criada se aparecer de novo.
  const excluida = (i: number) => nomes.has(codigos[i]) && existentes[i].data()?.removida === true;
  const faltando = codigos.filter((_, i) => !existentes[i].exists || excluida(i));
  if (!faltando.length) return [];

  // Etapas com pessoa na política já nascem com ela, se a conta existir e estiver ativa. As demais
  // ficam sem pessoa fixa, para a praça decidir.
  const usuarios = await db.collection("users").get();
  const contaDe = (nome: string) =>
    nome ? usuarios.docs.find((d) => d.data().ativo === true && normalize(String(d.data().nome ?? "")).split(" ")[0] === normalize(nome)) : undefined;

  const gravadas: string[] = [];
  for (const codigo of faltando.sort()) {
    // Registradas todas de uma vez, para a "próxima etapa" considerar as outras novas.
    registrarEtapas(novas);
    const nomeEtapa = nomes.get(codigo);
    const padrao = regraPadrao(codigo);
    const fixa = contaDe(responsavelDaEtapa(codigo, padrao.cargo));
    const resumo = "Política oficial gravada automaticamente na importação.";
    const regra = {
      ...padrao,
      colaboradorId: fixa?.id ?? "",
      colaboradorNome: fixa ? String(fixa.data().nome) : "",
      origem: ORIGEM_SUGERIDA,
      ...(nomeEtapa ? { nomeEtapa, criadaAutomaticamente: true, revisadaPeloGestor: false } : {}),
      removida: false,
      ultimaAlteracao: { porNome: "Sugestão automática", em: agora, resumo },
    };
    const lote = db.batch();
    if (existentes[codigos.indexOf(codigo)].exists) lote.set(colecao.doc(codigo), regra);
    else lote.create(colecao.doc(codigo), regra);
    lote.create(colecao.doc(codigo).collection("historico").doc(), { porId: autor.uid, porNome: autor.nome ?? "", em: agora, resumo });
    try {
      await lote.commit();
      gravadas.push(codigo);
    } catch (e) {
      // Alguém salvou a regra no meio do caminho: a dele vale.
      if (!(await colecao.doc(codigo).get()).exists) throw e;
    }
  }
  return gravadas;
}

/** Baixa (ou desfaz) um documento. false = a pasta ou o item não existe. */
export async function marcarDocumento(db: Firestore, id: string, documento: string, marcado: boolean, autor: Autor): Promise<boolean> {
  await carregarDocumentosBasicos(db);
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return null;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    const item = documentosDaPasta(pasta).find((d) => d.id === documento);
    if (!item) return null;
    // Item a item: duas pessoas marcando ao mesmo tempo não se sobrescrevem.
    t.update(ref, { "checklist.documentos": marcado ? FieldValue.arrayUnion(documento) : FieldValue.arrayRemove(documento) });
    return { pasta, texto: item.texto, mudou: (pasta.checklist?.documentos ?? []).includes(documento) !== marcado };
  });
  if (!feito) return false;
  if (feito.mudou) {
    const tipo = marcado ? "CHECKLIST_MARCADO" : "CHECKLIST_DESMARCADO";
    await registrarEventos(db, autor, [{ tipo, pasta: feito.pasta, detalhes: { lista: "documentos", item: feito.texto, itemId: documento } }]);
  }
  return true;
}

/** Acrescenta um item ao checklist só deste card. */
export async function adicionarItem(
  db: Firestore,
  id: string,
  texto: string,
  autor: Autor,
  agora = new Date().toISOString()
): Promise<"ok" | "nao_existe" | "repetido"> {
  await carregarDocumentosBasicos(db);
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return "nao_existe" as const;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    const item: ItemEspecifico = { id: idDoExtra(texto), texto, criadoEm: agora, autorNome: autor.nome ?? "" };
    if (documentosDaPasta(pasta).some((d) => d.id === item.id || chave(d.texto) === chave(texto))) return "repetido" as const;
    t.update(ref, { documentosEspecificos: FieldValue.arrayUnion(item) });
    return { pasta, item };
  });
  if (typeof feito === "string") return feito;
  await registrarEventos(db, autor, [{ tipo: "ITEM_ADICIONADO", pasta: feito.pasta, detalhes: { item: texto, itemId: feito.item.id } }]);
  return "ok";
}

/** Só retira o que foi adicionado à mão. false = o item não existe. */
export async function removerItem(db: Firestore, id: string, itemId: string, autor: Autor): Promise<boolean> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return null;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    const item = pasta.documentosEspecificos?.find((d) => d.id === itemId);
    if (!item) return null;
    t.update(ref, { documentosEspecificos: FieldValue.arrayRemove(item), "checklist.documentos": FieldValue.arrayRemove(itemId) });
    return { pasta, item };
  });
  if (!feito) return false;
  await registrarEventos(db, autor, [{ tipo: "ITEM_REMOVIDO", pasta: feito.pasta, detalhes: { item: feito.item.texto, itemId } }]);
  return true;
}

/** false = pasta não existe. */
export async function marcarChecklist(db: Firestore, id: string, etapa: string, marcados: string[], autor: Autor): Promise<boolean> {
  const ref = db.collection(COLECAO_PASTAS).doc(id);
  const feito = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) return null;
    const pasta = { ...(snap.data() as PastaOperacional), id };
    t.update(ref, { [`checklist.${chaveChecklist(etapa)}`]: marcados });
    return { pasta, antes: pasta.checklist?.[chaveChecklist(etapa)] ?? [] };
  });
  if (!feito) return false;
  const evento = (tipo: "CHECKLIST_MARCADO" | "CHECKLIST_DESMARCADO") => (item: string) => ({
    tipo,
    pasta: feito.pasta,
    detalhes: { lista: "passos", etapaDoItem: etapa, item },
  });
  await registrarEventos(db, autor, [
    ...marcados.filter((p) => !feito.antes.includes(p)).map(evento("CHECKLIST_MARCADO")),
    ...feito.antes.filter((p) => !marcados.includes(p)).map(evento("CHECKLIST_DESMARCADO")),
  ]);
  return true;
}
