// Formatação e marca de rodízio do cronômetro de quadra. O "tick" em si
// (setInterval) e a vibração ficam na página — não são lógica pura.

export function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function isRotationMark(totalSeconds: number, intervalMinutes: number): boolean {
  if (intervalMinutes <= 0) return false
  return totalSeconds > 0 && totalSeconds % (intervalMinutes * 60) === 0
}
