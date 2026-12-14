// Quais cards a fila mostra, conforme os gatilhos da etapa: card individual (na entrada ou por dias
// parados) e, passando do limite de volume, um único card resumo. O card resumo é calculado a partir
// das pastas; no banco fica só o estado dele (aguardando e mensagem gerada). Módulo puro: usado pela tela, pelo servidor e pelos testes.
import { rotuloDaEtapa } from "@/lib/etapas/catalogo";
import { gatilhos, migrarGatilhos, type Regra } from "@/lib/etapas/regras";
import { diasUteisEntre } from "@/lib/kanban/diasUteis";
import { datasDosFeriados, type Feriado } from "@/lib/kanban/feriados";
import { emEspera, esperaVencida, type MotivoRetorno, type StatusOperacional } from "@/lib/kanban/espera";
import { primeiroNome } from "@/lib/kanban/iaCard";
import { distribuir, type PastaOperacional } from "@/lib/kanban/pastas";
import { concluida } from "@/lib/kanban/situacao";
import { responsavelPadrao } from "@/lib/services/taskRouter";

/** Um documento por card de regra. Só o servidor (Admin SDK) lê e grava. */
export const COLECAO_ALERTAS = "alertas_lote";
export const ID_DE_ALERTA = /^\d{1,2}\.\d{2,3}(__[a-z0-9._-]+)?$/;

export interface EstadoDoAlerta {
  statusOperacional?: StatusOperacional;
  aguardandoDesde?: string;
  aguardandoPrazoEm?: string;
  aguardandoMotivo?: string;
  aguardandoPorUid?: string;
  aguardandoPorNome?: string;
  /** As pastas que estavam no lote quando ele foi cobrado. */
  cobradas?: string[];
  mensagem?: string;
  /** Retrato do lote para o qual a mensagem foi escrita. */
  mensagemHash?: string;
  /** Preenchido quando o lote voltou a caber no limite. */
  encerradoEm?: string;
}

export interface AlertaDeLote {
  /** O mesmo id do card de regra. */
  id: string;
  regra: Regra;
  codigo: string;
  praca: string;
  responsavel: string;
  limite: number;
  /** Da que está há mais tempo na etapa para a mais recente. */
  pastas: (PastaOperacional & { praca: string })[];
  estado: EstadoDoAlerta;
  aguardando: boolean;
  retorno: MotivoRetorno | null;
  hash: string;
}

/** A pasta tem card avulso? Na entrada, ou depois de atingir os dias da regra. */
export function temCardIndividual(p: Pick<PastaOperacional, "etapaDesde">, regra: Partial<Regra>, praca: string, feriados: Feriado[] = [], agora = new Date()): boolean {
  const { naEntrada, dias } = gatilhos(regra);
  return naEntrada || (dias > 0 && diasUteisEntre(p.etapaDesde, agora, datasDosFeriados(feriados, praca)) >= dias);
}

/** djb2: muda quando entra ou sai pasta do lote. */
function retrato(partes: string[]): string {
  let h = 5381;
  for (const c of partes.join("|")) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

export function separarPorVolume(
  pastas: PastaOperacional[],
  regras: Regra[],
  empreendimentos: { nome: string; praca: string }[],
  estados: Record<string, EstadoDoAlerta> = {},
  agora = new Date(),
  feriados: Feriado[] = []
): { individuais: PastaOperacional[]; alertas: AlertaDeLote[]; silenciosas: number } {
  const individuais: PastaOperacional[] = [];
  const grupos = new Map<string, { regra: Regra; pastas: AlertaDeLote["pastas"] }>();
  for (const pasta of pastas) {
    const { regra, praca } = distribuir(pasta, regras, empreendimentos);
    // Concluída fica visível em "Concluídos" e não conta como parada no lote.
    const feita = concluida(pasta);
    if (feita || temCardIndividual(pasta, regra, praca, feriados, agora)) individuais.push(pasta);
    if (feita || !gatilhos(regra).volume) continue;
    const grupo = grupos.get(regra.id) ?? { regra, pastas: [] };
    grupo.pastas.push({ ...pasta, praca });
    grupos.set(regra.id, grupo);
  }

  const alertas: AlertaDeLote[] = [];
  const comCard = new Set(individuais.map((p) => p.id));
  for (const [id, { regra, pastas: doGrupo }] of grupos) {
    const limite = gatilhos(regra).volume;
    if (doGrupo.length <= limite) continue;
    for (const p of doGrupo) comCard.add(p.id);
    doGrupo.sort((a, b) => a.etapaDesde.localeCompare(b.etapaDesde) || a.cliente.localeCompare(b.cliente, "pt-BR"));
    const pracas = [...new Set(doGrupo.map((p) => p.praca))];
    const praca = regra.praca || (pracas.length === 1 ? pracas[0] : "");
    const responsavel = primeiroNome((migrarGatilhos(regra) as Partial<Regra>).responsavelAlertaVolumeNome || regra.colaboradorNome) || responsavelPadrao(regra.cargo, praca, regra.codigo);
    const estado = estados[id] ?? {};
    const cobradas = new Set(estado.cobradas ?? []);
    // Pasta que não estava na cobrança devolve o lote à fila, como uma novidade da planilha.
    const cresceu = estado.statusOperacional === "AGUARDANDO" && doGrupo.some((p) => !cobradas.has(p.id));
    const aguardando = !cresceu && emEspera(estado, agora);
    alertas.push({
      id,
      regra,
      codigo: regra.codigo,
      praca,
      responsavel,
      limite,
      pastas: doGrupo,
      estado,
      aguardando,
      retorno: cresceu ? "LOTE_AUMENTOU" : esperaVencida(estado, agora) ? "PRAZO_VENCIDO" : null,
      hash: retrato(doGrupo.map((p) => `${p.id}:${p.etapaDesde}`).sort()),
    });
  }
  // Sem card nenhum por enquanto.
  return { individuais, alertas, silenciosas: pastas.filter((p) => !comCard.has(p.id)).length };
}

export const tituloDoAlerta = (a: AlertaDeLote) => `Existem ${a.pastas.length} pastas paradas na ${a.codigo} — cobrar o correspondente`;

export const acaoDoAlerta = (a: AlertaDeLote) =>
  `${a.responsavel ? `Oi, ${a.responsavel}!` : "Oi!"} Já acumulamos ${a.pastas.length} pastas paradas na etapa ${a.codigo} (acima do limite de ${a.limite}). Vale acionar o correspondente para dar vazão nesse lote.`;

/** "há 3 dias úteis" na etapa. */
export function tempoNaEtapa(etapaDesde: string, agora = new Date(), feriados?: ReadonlySet<string>): string {
  const dias = diasUteisEntre(etapaDesde, agora, feriados);
  return dias ? `há ${dias} ${dias === 1 ? "dia útil" : "dias úteis"}` : "entrou hoje";
}

/** A lista e as frases de ligação são escritas aqui; a IA só troca a abertura e o fechamento. */
export function mensagemDoLote(a: AlertaDeLote, agora = new Date(), feriados?: ReadonlySet<string>, abertura = "", fechamento = ""): string {
  const lista = a.pastas.map((p) => {
    const imovel = [p.empreendimento, p.unidade && `unidade ${p.unidade}`].filter(Boolean).join(", ");
    return `• ${p.cliente}${p.numero ? ` — Pasta nº ${p.numero}` : ""}${imovel ? ` · ${imovel}` : ""} (${tempoNaEtapa(p.etapaDesde, agora, feriados)})`;
  });
  return [
    abertura || `Olá! Temos ${a.pastas.length} pastas paradas na etapa ${rotuloDaEtapa(a.codigo)} e precisamos dar andamento nelas.`,
    lista.join("\n"),
    fechamento || "Consegue priorizar essas análises e nos dar um retorno?",
  ].join("\n\n");
}
