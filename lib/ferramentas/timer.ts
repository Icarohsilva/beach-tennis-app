// Tempo e rodízio do cronômetro de quadra. O tempo vem do RELÓGIO (Date.now),
// nunca de uma contagem de ticks: com a tela bloqueada o navegador pausa o
// setInterval, e contar ticks faria o cronômetro perder minutos de jogo.
// O tick em si, o alerta e a vibração ficam no componente.

export function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function isRotationMark(totalSeconds: number, intervalMinutes: number): boolean {
  if (intervalMinutes <= 0) return false
  return totalSeconds > 0 && totalSeconds % (intervalMinutes * 60) === 0
}

export interface TimerClock {
  /** Milissegundos já acumulados em rodadas anteriores (antes da última pausa). */
  accumulatedMs: number
  /** Date.now() do último "iniciar"; null com o cronômetro parado. */
  startedAt: number | null
}

export function elapsedSeconds(clock: TimerClock, now: number): number {
  const running = clock.startedAt === null ? 0 : Math.max(0, now - clock.startedAt)
  return Math.floor((clock.accumulatedMs + running) / 1000)
}

/**
 * Quantos rodízios já se completaram. O alerta dispara quando este número
 * AUMENTA entre dois instantes, o que pega a marca mesmo se nenhum tick caiu
 * exatamente nela (tela bloqueada, aba em segundo plano).
 */
export function rotationsCompleted(totalSeconds: number, intervalMinutes: number): number {
  if (intervalMinutes <= 0) return 0
  return Math.floor(totalSeconds / (intervalMinutes * 60))
}
