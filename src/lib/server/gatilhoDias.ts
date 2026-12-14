// Gatilho por dias parados. Não há agendador: roda na importação e quando alguém abre a fila.
import type { Firestore } from "firebase-admin/firestore";
import { gatilhos, type Regra } from "@/lib/etapas/regras";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { emEspera } from "@/lib/kanban/espera";
import { concluida } from "@/lib/kanban/situacao";
import { datasDosFeriados, FERIADOS_PADRAO, type Feriado } from "@/lib/kanban/feriados";
import { COLECAO_PASTAS, distribuir, type PastaOperacional } from "@/lib/kanban/pastas";
import { registrarEventos, type EventoPendente } from "@/lib/server/auditoria";
import { listarEmpreendimentos } from "@/lib/server/empreendimentos";
import { listarRegras } from "@/lib/server/etapas";
import { lerFeriados } from "@/lib/server/feriados";
import { camposDeRetorno, eventoDeRetorno, SISTEMA } from "@/lib/server/operacao";

interface Contexto {
  regras: Regra[];
  empreendimentos: { nome: string; praca: string }[];
  feriados: Feriado[];
}

/**
 * O ciclo de recobrança que está devendo (1 ao atingir a meta, 2 no dobro…). null = nada a disparar.
 * Pasta colocada em aguardando já no ciclo atual conta como cobrada.
 */
function cicloDevido(p: PastaOperacional, c: Contexto, agora: string) {
  const { regra, praca } = distribuir(p, c.regras, c.empreendimentos);
  const meta = gatilhos(regra).dias;
  if (!meta) return null;
  const feriados = datasDosFeriados(c.feriados, praca);
  const diasEm = (quando: string) => diasUteisEntre(p.etapaDesde, new Date(quando), feriados);
  const dias = diasEm(agora);
  const ciclo = Math.floor(dias / meta);
  const disparado = p.alertaDias?.etapaDesde === p.etapaDesde && p.alertaDias.meta === meta ? p.alertaDias.ciclo : 0;
  // Concluir a ação também conta como cobrança: só um ciclo novo traz o card de volta.
  const cobradaEm = emEspera(p, new Date(agora)) ? p.aguardandoDesde : concluida(p) ? p.conclusao!.em : undefined;
  const cobrado = cobradaEm ? Math.floor(diasEm(cobradaEm) / meta) : 0;
  return ciclo > Math.max(disparado, cobrado) ? { ciclo, meta, dias } : null;
}

/** Marca o ciclo na pasta e traz de volta a que estava aguardando. Devolve a lista atualizada. */
export async function dispararPorDias(db: Firestore, pastas: PastaOperacional[], agora = new Date().toISOString()): Promise<PastaOperacional[]> {
  const regras = await listarRegras(db);
  if (!regras.some((r) => gatilhos(r).dias)) return pastas;
  const [empreendimentos, feriados] = await Promise.all([listarEmpreendimentos(db), lerFeriados(db).catch(() => FERIADOS_PADRAO)]);
  const contexto = { regras, empreendimentos, feriados };
  const eventos: EventoPendente[] = [];
  const novas = new Map<string, PastaOperacional>();

  for (const lida of pastas) {
    if (!cicloDevido(lida, contexto, agora)) continue;
    const ref = db.collection(COLECAO_PASTAS).doc(lida.id);
    // Relê dentro da transação: a pasta pode ter mudado de etapa ou sido cobrada agora.
    const feito = await db.runTransaction(async (t) => {
      const snap = await t.get(ref);
      if (!snap.exists) return null;
      const pasta = { ...(snap.data() as PastaOperacional), id: lida.id };
      const devido = cicloDevido(pasta, contexto, agora);
      if (!devido) return null;
      const alertaDias = { etapaDesde: pasta.etapaDesde, ciclo: devido.ciclo, meta: devido.meta, em: agora };
      const voltou = pasta.statusOperacional === "AGUARDANDO" || concluida(pasta);
      t.update(ref, { alertaDias, ...(voltou ? camposDeRetorno("DIAS_NA_ETAPA", agora) : {}) });
      return { pasta, alertaDias, voltou, dias: devido.dias };
    });
    if (!feito) continue;
    const { pasta, alertaDias, voltou, dias } = feito;
    eventos.push({ tipo: "ALERTA_DIAS", pasta: { ...pasta, alertaDias }, detalhes: { dias, meta: alertaDias.meta, ciclo: alertaDias.ciclo } });
    if (voltou) eventos.push(eventoDeRetorno(pasta, "DIAS_NA_ETAPA"));
    const { aguardandoDesde: _d, aguardandoPrazoEm: _p, aguardandoMotivo: _m, aguardandoPorUid: _u, aguardandoPorNome: _n, conclusao: _c, ...resto } = lida;
    novas.set(lida.id, voltou ? { ...resto, alertaDias, statusOperacional: "ATIVO", retornoEm: agora, retornoMotivo: "DIAS_NA_ETAPA" } : { ...lida, alertaDias });
  }
  await registrarEventos(db, SISTEMA, eventos);
  return pastas.map((p) => novas.get(p.id) ?? p);
}
