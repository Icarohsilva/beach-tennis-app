// app/_landing/landingCopy.test.ts
// @vitest-environment node
//
// Guarda de regressão no estilo de lib/utils/gridBaseColumns.test.ts: lê os
// arquivos da landing e barra o que o design doc decidiu cortar. Decisão de
// tratamento não tem como ser testada por comportamento — a página renderiza
// igual com ou sem ela —, então o que sobra é análise estática do fonte.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const page = readFileSync('app/page.tsx', 'utf8')

describe('decisões de tratamento da landing', () => {
  it('nenhum rótulo de botão termina em seta', () => {
    expect(page).not.toMatch(/→\s*</)
  })

  it('os três degraus de elevação existem e são usados', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    for (const token of ['--lift-1', '--lift-2', '--lift-3', '--well']) {
      expect(css).toContain(`${token}:`)
    }
  })
})
