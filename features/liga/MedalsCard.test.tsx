import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { LigaMedal } from '@/types'

const loadMedalRarity = vi.fn()
vi.mock('./actions', () => ({ loadMedalRarity: (...a: unknown[]) => loadMedalRarity(...a) }))

import { MedalsCard } from './MedalsCard'

function medal(key: string, sport: string | null = 'beach_tennis'): LigaMedal {
  return { id: key, organization_id: 'o', student_id: 's', medal_key: key, sport, earned_at: '2026-12-01', seen_at: null }
}

beforeEach(() => loadMedalRarity.mockReset())

describe('MedalsCard', () => {
  it('família aparece como UMA medalha, no maior nível, com a contagem de níveis', () => {
    render(
      <MedalsCard medals={[medal('aulas_10'), medal('aulas_50')]} sport="beach_tennis" familyValues={{ aulas: 60 }} />,
    )
    expect(screen.getByRole('button', { name: 'Presença constante, nível 2 de 4' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Pegando o ritmo/ })).toBeNull()
  })

  it('o próximo degrau mostra quanto falta e a barra de progresso entre os níveis', () => {
    render(<MedalsCard medals={[medal('aulas_10'), medal('aulas_50')]} sport="beach_tennis" familyValues={{ aulas: 60 }} />)
    expect(screen.getByText('Faltam 40 aulas')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Progresso para Century' })).toHaveAttribute('aria-valuenow', '20')
  })

  it('tocar na medalha abre o detalhe com a raridade lida sob demanda, uma vez só', async () => {
    loadMedalRarity.mockResolvedValue({ percent: 25 })
    render(<MedalsCard medals={[medal('aulas_10')]} sport="beach_tennis" familyValues={{ aulas: 12 }} />)
    const btn = screen.getByRole('button', { name: 'Pegando o ritmo, nível 1 de 4' })
    fireEvent.click(btn)
    expect(await screen.findByText('25% dos alunos da arena têm esta medalha')).toBeInTheDocument()
    expect(loadMedalRarity).toHaveBeenCalledWith('aulas_10', 'beach_tennis')
    fireEvent.click(btn)
    fireEvent.click(btn)
    await waitFor(() => expect(screen.getByRole('region', { name: 'Detalhe de Pegando o ritmo' })).toBeInTheDocument())
    expect(loadMedalRarity).toHaveBeenCalledTimes(1)
  })

  it('arena pequena: sem percentual, o detalhe explica em vez de inventar número', async () => {
    loadMedalRarity.mockResolvedValue({ percent: null })
    render(<MedalsCard medals={[medal('aulas_10')]} sport="beach_tennis" familyValues={{ aulas: 12 }} />)
    fireEvent.click(screen.getByRole('button', { name: /Pegando o ritmo/ }))
    expect(await screen.findByText('A raridade aparece quando a arena tiver mais alunos.')).toBeInTheDocument()
  })

  it('sem medalha: mantém a mensagem da primeira conquista', () => {
    render(<MedalsCard medals={[]} sport="beach_tennis" familyValues={{ aulas: 3 }} />)
    expect(screen.getByText(/Nenhuma ainda/)).toBeInTheDocument()
    expect(screen.getByText('Faltam 7 aulas')).toBeInTheDocument()
  })
})
