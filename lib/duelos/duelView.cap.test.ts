// lib/duelos/duelView.cap.test.ts
// O texto do teto do par sai de DUEL_LIMITS, não de um "3" escrito à mão: com outro teto, outro
// número. Arquivo próprio porque o mock troca DUEL_LIMITS para o arquivo inteiro.
import { describe, it, expect, vi } from 'vitest'

vi.mock('./rules', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./rules')>()
  return { ...orig, DUEL_LIMITS: { ...orig.DUEL_LIMITS, pairMonthlyCap: 5 } }
})

import { confirmedPointsText } from './duelView'

describe('confirmedPointsText e o teto do par', () => {
  it('cita o teto configurado', () => {
    expect(confirmedPointsText(0)).toMatch(/já houve 5 duelos valendo/)
  })
})
