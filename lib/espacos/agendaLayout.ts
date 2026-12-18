// lib/espacos/agendaLayout.ts
// Regras puras da agenda do dia: faixas lado a lado, "o que está rolando agora" e
// "até quando está livre". Todas as horas são 'HH:MM' de Brasília (string compara
// certo porque é zero-padded; o fim de um bloco que vai até a meia-noite é '24:00').
import type { OccupancySource } from '@/types'

export type BlockKind = 'aula' | 'dayuse' | 'torneio' | 'aluguel'

export interface AgendaBlock {
  id: string
  spaceNumber: number
  start: string
  end: string
  kind: BlockKind
  source: OccupancySource
  sourceId: string
  title: string
  detail: string
  href: string
  forced: boolean
  forcedReason: 'admin' | 'conflict' | null
  draggable: boolean
  /**
   * Aula: quantos alunos são esperados (a mesma conta do `n/lotação` do detalhe, que segue
   * `expectedStudentIds`) — é quem recebe o aviso se a aula for movida. A confirmação do
   * arrasto mostra este número; ler do `detail` quebraria na primeira mudança de texto.
   */
  expectedCount?: number
}

export type LaidOutBlock = AgendaBlock & { lane: number; lanes: number }

const byPosition = (a: AgendaBlock, b: AgendaBlock) =>
  a.spaceNumber - b.spaceNumber || a.start.localeCompare(b.start) || a.id.localeCompare(b.id)

/**
 * Faixas por espaço. Blocos que se sobrepõem (mesmo transitivamente) formam um grupo;
 * dentro dele cada bloco entra na primeira faixa livre, por ordem de início. `lanes` é
 * quantas faixas o grupo precisa. Encostar (fim == início) não é sobrepor.
 */
export function layoutLanes(blocks: AgendaBlock[]): LaidOutBlock[] {
  const sorted = [...blocks].sort(byPosition)
  const out: LaidOutBlock[] = []

  let i = 0
  while (i < sorted.length) {
    const space = sorted[i].spaceNumber
    let groupEnd = ''
    const cluster: LaidOutBlock[] = []
    const laneEnds: string[] = []

    while (i < sorted.length && sorted[i].spaceNumber === space) {
      const b = sorted[i]
      // Começou depois de tudo o que o grupo ocupava: fecha o grupo anterior.
      if (cluster.length > 0 && b.start >= groupEnd) {
        flush(cluster, laneEnds.length, out)
        cluster.length = 0
        laneEnds.length = 0
      }
      let lane = laneEnds.findIndex((end) => end <= b.start)
      if (lane === -1) {
        lane = laneEnds.length
        laneEnds.push(b.end)
      } else {
        laneEnds[lane] = b.end
      }
      groupEnd = cluster.length === 0 || b.end > groupEnd ? b.end : groupEnd
      cluster.push({ ...b, lane, lanes: 1 })
      i++
    }
    flush(cluster, laneEnds.length, out)
  }
  return out
}

function flush(cluster: LaidOutBlock[], lanes: number, out: LaidOutBlock[]) {
  for (const c of cluster) out.push({ ...c, lanes })
}

/** O bloco que cobre `time` ([início, fim)); com mais de um, o não forçado. */
export function statusAt(blocks: AgendaBlock[], spaceNumber: number, time: string): AgendaBlock | null {
  const hits = blocks.filter((b) => b.spaceNumber === spaceNumber && b.start <= time && time < b.end)
  if (hits.length === 0) return null
  return hits.find((b) => !b.forced) ?? hits[0]
}

/**
 * Início mais cedo, naquele espaço, que seja >= `time` e de um bloco que NÃO cobre
 * `time` (o que cobre já está em andamento). null se nada vem depois.
 */
export function nextBusy(blocks: AgendaBlock[], spaceNumber: number, time: string): string | null {
  let best: string | null = null
  for (const b of blocks) {
    if (b.spaceNumber !== spaceNumber || b.start < time) continue
    if (b.start <= time && time < b.end) continue
    if (best === null || b.start < best) best = b.start
  }
  return best
}

/** Amplia a faixa da grade para caber todo bloco, senão ele seria desenhado fora dela. */
export function widenRange(range: [string, string], blocks: AgendaBlock[]): [string, string] {
  let [open, close] = range
  for (const b of blocks) {
    if (b.start < open) open = b.start
    if (b.end > close) close = b.end
  }
  return [open, close]
}

// ---------------------------------------------------------------------------
// Conflitos à frente
// ---------------------------------------------------------------------------

export interface OccRange {
  id: string
  spaceId: string
  forced: boolean
  startMs: number
  endMs: number
}

/**
 * Quantas ocupações FORÇADAS ainda não terminadas continuam sobrepostas a ao menos
 * uma OUTRA do mesmo espaço. Forçada cujo par já foi apagado deixa de contar.
 * Intervalos [início, fim): encostar não sobrepõe.
 */
export function countConflictingForced(rows: OccRange[], nowMs: number): number {
  return conflictingForcedIds(rows, nowMs).length
}

/** Os ids das forçadas contadas por `countConflictingForced`, em ordem de início. */
export function conflictingForcedIds(rows: OccRange[], nowMs: number): string[] {
  const bySpace = new Map<string, OccRange[]>()
  for (const r of rows) {
    const list = bySpace.get(r.spaceId)
    if (list) list.push(r)
    else bySpace.set(r.spaceId, [r])
  }
  const hits: OccRange[] = []
  for (const list of Array.from(bySpace.values())) {
    for (const f of list) {
      if (!f.forced || f.endMs <= nowMs) continue
      if (list.some((o) => o.id !== f.id && o.startMs < f.endMs && f.startMs < o.endMs)) hits.push(f)
    }
  }
  return hits.sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id)).map((h) => h.id)
}
