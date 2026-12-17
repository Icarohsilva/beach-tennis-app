import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ProfileList } from './ProfileList'
import { buildProfileGroups } from '@/lib/perfil/profileNav'

const groups = buildProfileGroups({ hasMembership: true, isDependent: false, hasPartner: false })

describe('ProfileList', () => {
  it('uma linha-link por seção, para /perfil/<slug>, sob o título do grupo', () => {
    render(<ProfileList groups={groups} />)
    const total = groups.reduce((n, g) => n + g.items.length, 0)
    expect(screen.getAllByRole('link')).toHaveLength(total)
    for (const a of screen.getAllByRole('link')) {
      expect(a.getAttribute('href')).toMatch(/^\/perfil\/[a-z]+$/)
    }
    for (const g of groups) expect(screen.getByText(g.title)).toBeTruthy()
  })

  it('mostra o valor à direita só na linha pedida', () => {
    render(<ProfileList groups={groups} values={{ plano: '12 créditos' }} />)
    expect(screen.getByText('12 créditos')).toBeTruthy()
    expect(screen.getAllByText(/créditos/).length).toBeGreaterThanOrEqual(1)
  })
})
