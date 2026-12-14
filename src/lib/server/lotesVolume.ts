// Estado dos cards resumo de lote (ver lib/kanban/loteVolume). Só o servidor lê e grava.
import type { Firestore } from "firebase-admin/firestore";
import { datasDosFeriados } from "@/lib/kanban/feriados";
import { prazoDeEspera } from "@/lib/kanban/espera";
import { COLECAO_ALERTAS, separarPorVolume, type AlertaDeLote, type EstadoDoAlerta } from "@/lib/kanban/loteVolume";
import { COLECAO_PASTAS, type PastaOperacional } from "@/lib/kanban/pastas";
import { registrarEventos, type Autor, type TipoEvento } from "@/lib/server/auditoria";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { lerFeriados } from "@/lib/server/feriados";

export async function lerEstados(db: Firestore): Promise<Record<string, EstadoDoAlerta>> {
  const snap = await db.collection(COLECAO_ALERTAS).get();
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as EstadoDoAlerta]));
}

/** O lote como está agora no banco. null = não há mais pastas acima do limite. */
export async function carregarAlerta(db: Firestore, id: string, agora = new Date()): Promise<AlertaDeLote | null> {
  // listarRegras vem antes: põe no catálogo as etapas novas.
  const regras = await listarRegras(db);
  const [snap, empreendimentos, estado] = await Promise.all([db.collection(COLECAO_PASTAS).get(), listarEmpreendimentos(db), db.collection(COLECAO_ALERTAS).doc(id).get()]);
  const pastas = snap.docs.map((d) => ({ ...(d.data() as PastaOperacional), id: d.id }));
  const estados = estado.exists ? { [id]: estado.data() as EstadoDoAlerta } : {};
  return separarPorVolume(pastas, regras, empreendimentos, estados, agora).alertas.find((a) => a.id === id) ?? null;
}

/** Lote que voltou a caber no limite perde a espera e a mensagem: o próximo começa do zero. */
export async function encerrarLotesDentroDoLimite(
  db: Firestore,
  pastas: PastaOperacional[],
  estados: Record<string, EstadoDoAlerta>,
  agora = new Date().toISOString()
): Promise<Record<string, EstadoDoAlerta>> {
  const abertos = Object.entries(estados).filter(([, e]) => !e.encerradoEm);
  if (!abertos.length) return estados;
  const regras = await listarRegras(db);
  const ativos = new Set(separarPorVolume(pastas, regras, await listarEmpreendimentos(db)).alertas.map((a) => a.id));
  const restantes = { ...estados };
  for (const [id] of abertos) {
    if (ativos.has(id)) continue;
    restantes[id] = { encerradoEm: agora };
    await db.collection(COLECAO_ALERTAS).doc(id).set(restantes[id]);
  }
  return restantes;
}

/** Um evento por pasta do lote, para o histórico de cada uma mostrar a cobrança. */
export async function registrarNoLote(db: Firestore, alerta: AlertaDeLote, autor: Autor, tipo: TipoEvento, detalhes: Record<string, string | number | boolean | null> = {}) {
  await registrarEventos(
    db,
    autor,
    alerta.pastas.map((pasta) => ({ tipo, pasta, detalhes: { ...detalhes, loteId: alerta.id, totalNoLote: alerta.pastas.length } }))
  );
}

export async function aguardarLote(
  db: Firestore,
  id: string,
  motivo: string,
  autor: Autor,
  agora = new Date().toISOString()
): Promise<"ok" | "nao_existe" | "ja_aguardando"> {
  const alerta = await carregarAlerta(db, id, new Date(agora));
  if (!alerta) return "nao_existe";
  if (alerta.aguardando) return "ja_aguardando";
  const feriados = datasDosFeriados(await lerFeriados(db), alerta.praca);
  const { dias, prazoEm } = prazoDeEspera(alerta.codigo, agora, feriados, alerta.regra);
  await db.collection(COLECAO_ALERTAS).doc(id).set(
    {
      statusOperacional: "AGUARDANDO",
      aguardandoDesde: agora,
      aguardandoPrazoEm: prazoEm,
      aguardandoMotivo: motivo,
      aguardandoPorUid: autor.uid,
      aguardandoPorNome: autor.nome ?? "",
      cobradas: alerta.pastas.map((p) => p.id),
      encerradoEm: "",
    },
    { merge: true }
  );
  await registrarNoLote(db, alerta, autor, "STATUS_AGUARDANDO", { prazoEm, slaDias: dias, motivo });
  return "ok";
}

/** false = o lote não está aguardando. */
export async function retomarLote(db: Firestore, id: string, autor: Autor): Promise<boolean> {
  const alerta = await carregarAlerta(db, id);
  if (!alerta?.aguardando) return false;
  await db.collection(COLECAO_ALERTAS).doc(id).set({ statusOperacional: "ATIVO" }, { merge: true });
  await registrarNoLote(db, alerta, autor, "RETORNO_FILA_ATIVA", { motivo: "MANUAL" });
  return true;
}
