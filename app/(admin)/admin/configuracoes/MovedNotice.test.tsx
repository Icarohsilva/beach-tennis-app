import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MovedNotice } from './MovedNotice'
import { MOVED_SETTINGS } from '@/lib/admin/settingsNav'

describe('MovedNotice', () => {
  it('lista os 5 blocos que mudaram, cada um com o link do lugar novo', () => {
    render(<MovedNotice />)
    for (const m of MOVED_SETTINGS) {
      const a = screen.getByRole('link', { name: new RegExp(m.label) })
      expect(a.getAttribute('href')).toBe(m.href)
    }
    expect(screen.getAllByRole('link')).toHaveLength(5)
  })

  it('se anuncia como "Mudou de lugar"', () => {
    render(<MovedNotice />)
    expect(screen.getByText('Mudou de lugar')).toBeTruthy()
  })
})
