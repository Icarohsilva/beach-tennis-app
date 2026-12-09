// features/retrospectiva/OrgRetroView.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import type { RetroCard } from '@/lib/retrospectiva/cards'
import type { OrgRetro } from './loaders'

vi.mock('@/lib/retrospectiva/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/retrospectiva/share')>()),
  shareCardImage: vi.fn(),
}))

import { shareCardImage } from '@/lib/retrospectiva/share'
import { OrgRetroView } from './OrgRetroView'

const shareMock = vi.mocked(shareCardImage)

beforeEach(() => {
  shareMock.mockReset()
})

afterEach(() => {
  cleanup()
})

// Cartões como o `buildOrgCards` os entrega: só números da arena, nenhum nome de aluno.
const CARDS: RetroCard[] = [
  { kind: 'arena_abertura', eyebrow: 'Retrospectiva', headline: 'O 2026 da Arena Sol', stats: [], note: '22 jul a 8 dez' },
  {
    kind: 'arena_numeros',
    eyebrow: 'Os números',
    headline: 'O movimento da arena',
    stats: [{ value: '1.234', label: 'treinos' }],
  },
  {
    kind: 'arena_resumo',
    eyebrow: 'Resumo',
    headline: 'Nosso 2026 na Arena Sol',
    stats: [
      { value: '1.234', label: 'treinos' },
      { value: '87', label: 'alunos que treinaram' },
    ],
    note: '22 jul a 8 dez',
  },
]

const TOP_STUDENTS: OrgRetro['topStudents'] = [
  { name: 'Marina Albuquerque', treinos: 52 },
  { name: 'Caio Tavares', treinos: 47 },
  { name: 'Aluno sem nome', treinos: 1 },
]

const DATA: OrgRetro = {
  stats: {
    presencas: 1000,
    checkins: 234,
    treinos: 1234,
    activeStudents: 87,
    sessionsHeld: 310,
    strongestMonth: null,
    busiestWeekday: null,
    busiestHour: null,
    topClass: null,
    topStudents: [],
  },
  cards: CARDS,
  topStudents: TOP_STUDENTS,
  arena: { name: 'Arena Sol', logoUrl: null, brandColor: null },
  windowLabel: '22 jul a 8 dez',
}

const cardRegion = (card: RetroCard) => screen.getByRole('region', { name: card.eyebrow })

describe('OrgRetroView: cartões', () => {
  it('mostra um cartão por RetroCard, na ordem em que chegam', () => {
    const { container } = render(<OrgRetroView data={DATA} />)
    for (const card of CARDS) {
      const region = cardRegion(card)
      expect(within(region).getByRole('heading', { name: card.headline })).toBeInTheDocument()
    }
    const eyebrows = Array.from(container.querySelectorAll('li section')).map((s) => s.getAttribute('aria-label'))
    expect(eyebrows).toEqual(CARDS.map((c) => c.eyebrow))
  })

  it('os cartões são estáticos: o número final aparece de uma vez, sem contagem', () => {
    render(<OrgRetroView data={DATA} />)
    // Com `animate` o número vira "0" + o valor só para leitor de tela; sem animar, é só o valor.
    const numero = cardRegion(CARDS[1]).querySelector('li > div')
    expect(numero?.textContent).toBe('1.234')
  })

  it('cada cartão fica numa caixa 9:16 (o `h-full` do cartão precisa de altura definida)', () => {
    render(<OrgRetroView data={DATA} />)
    for (const card of CARDS) {
      const box = cardRegion(card).parentElement
      expect(box).toHaveClass('aspect-[9/16]')
      expect(box).toHaveClass('overflow-hidden')
    }
  })

  it('os cartões usam a variante grid: dimensionados pela largura da caixa, sem a folga do deck', () => {
    render(<OrgRetroView data={DATA} />)
    for (const card of CARDS) {
      const region = cardRegion(card)
      expect(region).toHaveClass('[container-type:inline-size]')
      expect(region.className).not.toContain('env(safe-area')
      expect(region.innerHTML).not.toContain('max-height')
    }
  })

  it('a grade tem a coluna do celular, duas no sm e filhos que podem encolher', () => {
    const { container } = render(<OrgRetroView data={DATA} />)
    const grade = container.querySelector('ul.grid')
    expect(grade).not.toBeNull()
    expect(grade).toHaveClass('grid-cols-1')
    expect(grade).toHaveClass('sm:grid-cols-2')
    for (const item of Array.from(grade!.children)) expect(item).toHaveClass('min-w-0')
  })
})

describe('OrgRetroView: compartilhar', () => {
  it('há um botão Compartilhar por cartão, FORA da caixa do cartão', () => {
    render(<OrgRetroView data={DATA} />)
    const botoes = screen.getAllByRole('button', { name: 'Compartilhar este cartão' })
    expect(botoes).toHaveLength(CARDS.length)
    CARDS.forEach((card, i) => {
      const caixa = cardRegion(card).parentElement as HTMLElement
      expect(caixa.contains(botoes[i])).toBe(false)
      // O botão é do mesmo item da grade do cartão: o seu cartão, não o do vizinho.
      expect(caixa.parentElement?.contains(botoes[i])).toBe(true)
    })
  })

  it('cada botão compartilha a imagem DA ARENA do seu cartão', async () => {
    shareMock.mockResolvedValue('shared')
    render(<OrgRetroView data={DATA} />)
    const botoes = screen.getAllByRole('button', { name: 'Compartilhar este cartão' })
    for (const botao of botoes) {
      fireEvent.click(botao)
      await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(botoes.indexOf(botao) + 1))
    }
    expect(shareMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/retrospectiva/card/arena_abertura?escopo=arena',
      '/api/retrospectiva/card/arena_numeros?escopo=arena',
      '/api/retrospectiva/card/arena_resumo?escopo=arena',
    ])
  })
})

describe('OrgRetroView: mais assíduos', () => {
  it('lista os alunos com o número de treinos de cada um, na ordem recebida', () => {
    render(<OrgRetroView data={DATA} />)
    const lista = screen.getByRole('list', { name: 'Mais assíduos' })
    const itens = within(lista).getAllByRole('listitem')
    expect(itens.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Marina Albuquerque'),
      expect.stringContaining('Caio Tavares'),
      expect.stringContaining('Aluno sem nome'),
    ])
    expect(itens[0]).toHaveTextContent('52 treinos')
    expect(itens[1]).toHaveTextContent('47 treinos')
  })

  it('um treino só fica no singular', () => {
    render(<OrgRetroView data={DATA} />)
    const itens = within(screen.getByRole('list', { name: 'Mais assíduos' })).getAllByRole('listitem')
    expect(itens[2]).toHaveTextContent('1 treino')
    expect(itens[2]).not.toHaveTextContent('1 treinos')
  })

  it('o nome do aluno só existe na lista: nenhum cartão o carrega', () => {
    render(<OrgRetroView data={DATA} />)
    const lista = screen.getByRole('list', { name: 'Mais assíduos' })
    for (const { name } of TOP_STUDENTS) {
      // Uma única vez na tela inteira, e dentro da lista.
      expect(screen.getAllByText(name, { exact: false })).toHaveLength(1)
      expect(lista).toHaveTextContent(name)
      for (const card of CARDS) expect(cardRegion(card)).not.toHaveTextContent(name)
    }
  })

  it('sem ninguém na lista não desenha título nem lista vazia', () => {
    render(<OrgRetroView data={{ ...DATA, topStudents: [] }} />)
    expect(screen.queryByText('Mais assíduos')).toBeNull()
    expect(screen.queryByRole('list', { name: 'Mais assíduos' })).toBeNull()
    // Os cartões continuam todos lá.
    expect(screen.getAllByRole('button', { name: 'Compartilhar este cartão' })).toHaveLength(CARDS.length)
  })
})
