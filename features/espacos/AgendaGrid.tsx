'use client'
// features/espacos/AgendaGrid.tsx
// Grade do dia: uma coluna por espaço, uma linha a cada 30 min. Só a grade rola na
// horizontal (contêiner próprio), nunca a página. O dono arrasta uma aula para outra
// quadra/horário; toque abre o bloco; todo bloco é um botão alcançável por teclado.
//
// Arrastar: pointer events com setPointerCapture. O MOUSE arrasta o bloco inteiro; dedo e
// caneta só pela ALÇA (`data-drag-handle`), e só ela tem `touch-action: none`. No bloco
// inteiro, todo deslize do dedo para rolar a página virava arrasto e remarcava a aula sem
// querer. Soltar não grava direto: "Mover aula?" mostra para onde vai e quantos alunos
// serão avisados, e cancelar devolve o bloco. A aritmética (encaixe do deslocamento, limite
// da faixa, 23:30) está em lib/espacos/agendaDrag.ts, pura e testada.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { GripVertical } from 'lucide-react'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { cn } from '@/lib/utils/cn'
import { layoutLanes, type AgendaBlock } from '@/lib/espacos/agendaLayout'
import {
  columnIndexAtEdges, dropTarget, isTap, moveConfirmMessage, sameSpot, toHHMM, toMinutes, SNAP_MINUTES,
  type DragTo,
} from '@/lib/espacos/agendaDrag'
import type { ConflictLine } from '@/lib/espacos/conflictText'
import { moveSessionOnAgenda } from './agendaActions'
import { useConfirmConflicts } from './useConfirmConflicts'
import { FORCED_BOX, FORCED_SEAL, KIND_LABEL, KIND_STYLE } from './agendaColors'
import type { Space } from '@/types'

export type MoveFn = (
  sessionId: string,
  to: { spaceNumber: number; start: string; end: string },
  opts?: { allowConflicts?: boolean },
) => Promise<{ error?: string; conflicts?: ConflictLine[]; affected?: number; warning?: string }>

/** Coluna da grade. `tappable`: espaço real, ativo e quadra (nunca a coluna sintética `legacy-N`). */
export type AgendaSpace = Pick<Space, 'number' | 'name'> & { tappable?: boolean }

interface Props {
  spaces: AgendaSpace[]
  blocks: AgendaBlock[]
  range: [string, string]
  /** Só o dono arrasta. */
  canDrag: boolean
  /** Costura de teste: a bancada injeta um fake; em produção é a server action. */
  onMove?: MoveFn
  /**
   * Toque numa célula de 30 min sem bloco (aluguel de balcão). Só existe com a prop, e só nas
   * colunas `tappable`; tocar num bloco continua abrindo o `href` dele.
   */
  onEmptyTap?: (spaceNumber: number, time: string) => void
}

const ROW_PX = 44 // altura de 30 min
const PPM = ROW_PX / SNAP_MINUTES
const HEAD_PX = 36
const AXIS_PX = 48
const COL_MIN_PX = 130

interface Drag { id: string; dx: number; dy: number; x: number }
type Notice = { tone: 'ok' | 'error'; text: string }

export function AgendaGrid({ spaces, blocks, range, canDrag, onMove = moveSessionOnAgenda as MoveFn, onEmptyTap }: Props) {
  const router = useRouter()
  const { confirmConflicts, dialog } = useConfirmConflicts()
  const { confirm, dialog: moveDialog } = useConfirm()
  const colEls = useRef<Array<HTMLDivElement | null>>([])
  const press = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null)
  // Arrasto de verdade: o `click` que o navegador dispara depois do pointerup não abre o bloco.
  const suppressClick = useRef(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [pending, setPending] = useState<Record<string, DragTo>>({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const loMin = toMinutes(range[0])
  const hiMin = toMinutes(range[1])
  const rows = Math.max(1, Math.ceil((hiMin - loMin) / SNAP_MINUTES))
  const bodyPx = (hiMin - loMin) * PPM

  // Dados novos do servidor substituem o "novo lugar" provisório.
  useEffect(() => { setPending({}) }, [blocks])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  const laid = useMemo(() => layoutLanes(blocks.map((b) => {
    const p = pending[b.id]
    return p ? { ...b, ...p } : b
  })), [blocks, pending])
  // Coluna com blocos lado a lado ganha largura proporcional (até 3 faixas): senão o título some.
  const lanesBySpace = useMemo(() => {
    const m = new Map<number, number>()
    for (const b of laid) m.set(b.spaceNumber, Math.max(m.get(b.spaceNumber) ?? 1, Math.min(b.lanes, 3)))
    return m
  }, [laid])
  const colMin = (n: number) => COL_MIN_PX * (lanesBySpace.get(n) ?? 1)
  const nameOf = (n: number) => spaces.find((s) => s.number === n)?.name ?? `Espaço ${n}`

  function open(b: AgendaBlock) {
    startNavigation()
    router.push(b.href)
  }

  // Colunas têm larguras diferentes (130 x faixas): mede as bordas reais a cada chamada, então
  // continua certo se a grade rolar na horizontal durante o arrasto.
  function colAt(x: number): number {
    const edges = spaces.map((_, i): [number, number] => {
      const r = colEls.current[i]?.getBoundingClientRect()
      return r ? [r.left, r.right] : [0, 0]
    })
    return columnIndexAtEdges(x, edges)
  }

  function targetFor(b: AgendaBlock, d: Drag): DragTo {
    const sp = spaces[colAt(d.x)] ?? spaces[0]
    return dropTarget(b, sp.number, d.dy / PPM, range)
  }

  function onDown(e: React.PointerEvent<HTMLButtonElement>, b: AgendaBlock) {
    suppressClick.current = false
    if (busy || e.button !== 0) return
    // Dedo/caneta fora da alça: não é arrasto. O navegador segue com o gesto (rolar, ou o
    // toque que vira `click` e abre o bloco).
    if (e.pointerType !== 'mouse' && !(e.target as Element).closest('[data-drag-handle]')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    press.current = { id: b.id, x: e.clientX, y: e.clientY, moved: false }
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const p = press.current
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.moved && isTap(dx, dy)) return
    p.moved = true
    suppressClick.current = true
    setDrag({ id: p.id, dx, dy, x: e.clientX })
  }

  function onUp(e: React.PointerEvent<HTMLButtonElement>, b: AgendaBlock) {
    const p = press.current
    press.current = null
    if (!p || p.id !== b.id) return
    // Toque parado: o `click` que vem em seguida abre o bloco.
    if (!p.moved) { setDrag(null); return }
    // Arrasto: o `click` (se o navegador mandar um) é engolido; depois dele a trava sai,
    // senão o próximo Enter do teclado também seria engolido. Toque arrastado não gera click.
    setTimeout(() => { suppressClick.current = false }, 0)
    const target = targetFor(b, { id: b.id, dx: e.clientX - p.x, dy: e.clientY - p.y, x: e.clientX })
    setDrag(null)
    if (!sameSpot(b, target)) void commit(b, target)
  }

  function onCancel() {
    press.current = null
    setDrag(null)
  }

  async function commit(b: AgendaBlock, target: DragTo) {
    const revert = () => setPending((cur) => {
      const { [b.id]: _gone, ...rest } = cur
      return rest
    })
    setBusy(true)
    setPending((cur) => ({ ...cur, [b.id]: target }))
    try {
      // Antes de gravar e avisar: o dono confere o destino e quantos alunos recebem o aviso.
      const { ok } = await confirm({
        title: 'Mover aula?',
        message: moveConfirmMessage({
          title: b.title, spaceName: nameOf(target.spaceNumber), start: target.start, end: target.end,
          expected: b.expectedCount,
        }),
        confirmLabel: 'Mover',
      })
      if (!ok) { revert(); return }
      let res = await onMove(b.sourceId, target)
      if (res.conflicts && res.conflicts.length > 0) {
        if (!(await confirmConflicts(res.conflicts))) { revert(); return }
        res = await onMove(b.sourceId, target, { allowConflicts: true })
      }
      if (res.error) { revert(); setNotice({ tone: 'error', text: res.error }); return }
      const n = res.affected ?? 0
      const base = n > 0 ? `Aula movida · ${n} ${n === 1 ? 'aluno avisado' : 'alunos avisados'}` : 'Aula movida'
      setNotice({ tone: 'ok', text: res.warning ? `${base}. ${res.warning}` : base })
      router.refresh()
    } catch {
      revert()
      setNotice({ tone: 'error', text: 'Não foi possível mover a aula. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  const dragged = drag ? blocks.find((b) => b.id === drag.id) : undefined
  const preview = dragged && drag ? targetFor(dragged, drag) : null

  return (
    <div className="space-y-3">
      <Legend canDrag={canDrag} />
      {notice && (
        <p
          role="status"
          className={cn(
            'rounded-lg border px-3 py-2 text-sm',
            notice.tone === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200',
          )}
        >
          {notice.text}
        </p>
      )}
      <div data-testid="agenda-scroll" className="overflow-x-auto rounded-xl border border-surface-border bg-surface-card">
        <div className="flex" style={{ minWidth: AXIS_PX + spaces.reduce((t, sp) => t + colMin(sp.number), 0) }}>
          <div className="sticky left-0 z-20 shrink-0 border-r border-surface-border bg-surface-card" style={{ width: AXIS_PX }}>
            <div style={{ height: HEAD_PX }} />
            <div className="relative" style={{ height: bodyPx }}>
              {Array.from({ length: rows }, (_, i) => loMin + i * SNAP_MINUTES)
                .filter((m) => m % 60 === 0)
                .map((m) => (
                  <span
                    key={m}
                    className="absolute right-1.5 -translate-y-1/2 text-[11px] tabular-nums text-slate-400"
                    style={{ top: (m - loMin) * PPM }}
                  >
                    {String(m / 60).padStart(2, '0')}:00
                  </span>
                ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-1">
            {spaces.map((sp, i) => (
              <div
                key={sp.number}
                ref={(el) => { colEls.current[i] = el }}
                className="flex-1 border-l border-surface-border first:border-l-0"
                style={{ minWidth: colMin(sp.number) }}
              >
                <div
                  className="flex items-center border-b border-surface-border px-2"
                  style={{ height: HEAD_PX }}
                >
                  <p className="min-w-0 truncate text-sm font-semibold text-white">{sp.name}</p>
                </div>
                <div
                  className="relative"
                  style={{
                    height: bodyPx,
                    backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${ROW_PX - 1}px, rgba(255,255,255,0.07) ${ROW_PX - 1}px, rgba(255,255,255,0.07) ${ROW_PX}px)`,
                  }}
                >
                  {preview && preview.spaceNumber === sp.number && (
                    <div
                      aria-hidden
                      data-testid="drop-preview"
                      className="pointer-events-none absolute inset-x-1 rounded-lg border-2 border-dashed border-brand-400 bg-brand-400/10"
                      style={{ top: (toMinutes(preview.start) - loMin) * PPM, height: (toMinutes(preview.end) - toMinutes(preview.start)) * PPM }}
                    />
                  )}
                  {onEmptyTap && sp.tappable && Array.from({ length: rows }, (_, r) => loMin + r * SNAP_MINUTES)
                    .filter((m) => !laid.some((b) => b.spaceNumber === sp.number
                      && toMinutes(b.start) < m + SNAP_MINUTES && m < toMinutes(b.end)))
                    .map((m) => (
                      <button
                        key={`empty-${m}`}
                        type="button"
                        data-empty-cell={`${sp.number}-${toHHMM(m)}`}
                        aria-label={`Novo aluguel no ${sp.name} às ${toHHMM(m)}`}
                        disabled={busy}
                        onClick={() => onEmptyTap(sp.number, toHHMM(m))}
                        className="absolute inset-x-0 rounded-md hover:bg-white/[0.06] focus:outline-none focus-visible:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-brand-400"
                        style={{ top: (m - loMin) * PPM, height: ROW_PX }}
                      />
                    ))}
                  {laid.filter((b) => b.spaceNumber === sp.number).map((b) => {
                    const canMove = canDrag && b.draggable
                    const draggable = canMove && !busy
                    const isDragging = drag?.id === b.id
                    return (
                      <button
                        key={b.id}
                        type="button"
                        data-block={b.id}
                        aria-label={`${b.start} às ${b.end}, ${nameOf(b.spaceNumber)}, ${b.title}${b.forced ? ', encaixe' : ''}`}
                        title={draggable ? 'Arraste para mudar de quadra ou horário' : undefined}
                        onClick={() => {
                          // Toque, clique ou teclado abrem; o clique que fecha um arrasto, não.
                          if (canMove && suppressClick.current) return
                          open(b)
                        }}
                        onPointerDown={canMove ? (e) => onDown(e, b) : undefined}
                        onPointerMove={canMove ? onPointerMove : undefined}
                        onPointerUp={canMove ? (e) => onUp(e, b) : undefined}
                        onPointerCancel={canMove ? onCancel : undefined}
                        className={cn(
                          'absolute select-none overflow-hidden rounded-lg border px-1.5 py-1 text-left shadow-md shadow-black/30',
                          'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                          KIND_STYLE[b.kind].box,
                          b.forced && FORCED_BOX,
                          draggable && 'cursor-grab',
                          isDragging && 'z-30 cursor-grabbing opacity-80 shadow-xl',
                        )}
                        style={{
                          top: (toMinutes(b.start) - loMin) * PPM + 1,
                          height: (toMinutes(b.end) - toMinutes(b.start)) * PPM - 2,
                          left: `calc(${(b.lane / b.lanes) * 100}% + 2px)`,
                          width: `calc(${100 / b.lanes}% - 4px)`,
                          transform: isDragging && drag ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined,
                        }}
                      >
                        <span className="flex min-w-0 items-start justify-between gap-1">
                          {canMove && (
                            // Alça: único ponto onde o dedo arrasta. Ocupa o próprio espaço na
                            // linha (o título encolhe ao lado dela, nunca fica por baixo).
                            <span
                              data-drag-handle
                              role="img"
                              aria-label={`Arrastar ${b.title}`}
                              title={`Arrastar ${b.title}`}
                              className={cn(
                                '-my-0.5 -ml-1 flex h-6 w-5 shrink-0 items-center justify-center rounded bg-black/20',
                                draggable && 'cursor-grab touch-none',
                              )}
                            >
                              <GripVertical aria-hidden className="h-3.5 w-3.5" />
                            </span>
                          )}
                          <span className="min-w-0 flex-1 truncate text-xs font-bold">{b.title}</span>
                          {b.forced && b.lanes === 1 && <span className={cn('shrink-0', FORCED_SEAL)}>encaixe</span>}
                        </span>
                        {b.forced && b.lanes > 1 && (
                          <span className={cn('mt-0.5 inline-block', FORCED_SEAL)}>encaixe</span>
                        )}
                        <span className="block min-w-0 truncate text-[11px] opacity-80">{b.start}–{b.end}</span>
                        {b.detail && <span className="block min-w-0 truncate text-[11px] opacity-80">{b.detail}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {moveDialog}
      {dialog}
    </div>
  )
}

function Legend({ canDrag }: { canDrag: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
      {(Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className={cn('h-2.5 w-2.5 rounded-sm', KIND_STYLE[k].dot)} />
          {KIND_LABEL[k]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm border-2 border-red-500" />
        Encaixe (sobreposto)
      </span>
      {canDrag && (
        <span className="text-slate-400">
          Arraste uma aula para mudar de quadra ou horário (no celular, pela alça).
        </span>
      )}
    </div>
  )
}
