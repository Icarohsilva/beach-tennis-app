import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ScheduleHub } from './ScheduleHub'
import { buildScheduleHub } from '@/lib/agenda/scheduleHub'

const groups = buildScheduleHub({ dayUseAvailable: true })

describe('ScheduleHub', () => {
  it('fechado: só o botão Agendar', () => {
    render(<ScheduleHub groups={groups} onPickWeek={() => {}} />)
    expect(screen.getByRole('button', { name: /Agendar/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('O que você quer agendar?')).toBeNull()
  })

  it('abre com grupos e linhas; Torneio é link', () => {
    render(<ScheduleHub groups={groups} onPickWeek={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Agendar/ }))
    expect(screen.getByRole('button', { name: /Agendar/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('O que você quer agendar?')).toBeInTheDocument()
    expect(screen.getByText('Quadras e espaços')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Torneio/ })).toHaveAttribute('href', '/torneios')
    expect(screen.getByRole('link', { name: /Day use/ })).toHaveAttribute('href', '/agendar/dayuse')
  })

  it('Aula leva à semana e fecha o painel', () => {
    const onPickWeek = vi.fn()
    render(<ScheduleHub groups={groups} onPickWeek={onPickWeek} />)
    fireEvent.click(screen.getByRole('button', { name: /Agendar/ }))
    fireEvent.click(screen.getByRole('button', { name: /Aula/ }))
    expect(onPickWeek).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('O que você quer agendar?')).toBeNull()
  })

  it('Escape fecha', () => {
    render(<ScheduleHub groups={groups} onPickWeek={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Agendar/ }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByText('O que você quer agendar?')).toBeNull()
  })
})
