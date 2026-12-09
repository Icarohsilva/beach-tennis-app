// lib/retrospectiva/types.ts
// Linhas cruas que alimentam a Retrospectiva. Puro, sem I/O: quem lê o banco
// (Task 6) devolve estas formas, e as contas (stats.ts) só enxergam elas.
//
// Datas são strings `YYYY-MM-DD` (nunca `Date`): comparam-se como texto e não
// sofrem deslocamento de fuso.

/** Presença do aluno numa aula. Já filtrada para status 'present' na leitura. */
export interface AttendanceRow {
  studentId: string
  sessionId: string
  /** YYYY-MM-DD */
  date: string
  /** HH:MM ou HH:MM:SS; nulo quando não há aula ligada à linha */
  startTime: string | null
  className: string | null
}

/** Confirmação de presença feita pelo próprio aluno no app (self check-in). */
export interface SelfCheckinRow {
  studentId: string
  /** YYYY-MM-DD */
  date: string
}

/** Check-in de parceiro (Wellhub/TotalPass), por webhook ou pelo app com print. */
export interface PartnerCheckinRow {
  studentId: string
  /** YYYY-MM-DD */
  date: string
}

/** Tudo o que a Retrospectiva lê, já dentro da janela e já filtrado. */
export interface RetroRows {
  attendance: AttendanceRow[]
  selfCheckins: SelfCheckinRow[]
  partnerCheckins: PartnerCheckinRow[]
}
