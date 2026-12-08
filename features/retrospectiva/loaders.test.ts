import { beforeEach, describe, expect, it, vi } from 'vitest'

// O módulo real puxa next/headers; os carregadores só precisam dos helpers abaixo.
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
  getAuthUser: vi.fn(),
  getActiveOrgId: vi.fn(),
  getCurrentOrg: vi.fn(),
  getStaffContext: vi.fn(),
}))

import {
  createAdminClient,
  getActiveOrgId,
  getAuthUser,
  getCurrentOrg,
  getStaffContext,
} from '@/lib/supabase/server'
import { getRetroEntryTreinos, loadMyRetro, loadOrgRetro } from './loaders'
import { makeFakeAdmin } from './testing/fakeAdmin'

const ORG = 'org-1'
const TODAY = '2026-12-08'

const ORG_ROW = { id: ORG, name: 'Arena Sol', logo_url: 'https://x/logo.png', brand_color: '#a8834f' }

/** Presença do aluno numa data (sessão distinta por data). */
function att(studentId: string, date: string) {
  return {
    student_id: studentId,
    session_id: `s-${studentId}-${date}`,
    class_sessions: {
      session_date: date,
      start_time: '19:00:00',
      classes: { name: 'Iniciante', start_time: '19:00:00' },
    },
  }
}

function useAdmin(tables: Record<string, unknown[]>) {
  const fake = makeFakeAdmin(tables)
  vi.mocked(createAdminClient).mockReturnValue(fake.client)
  return fake
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('getRetroEntryTreinos', () => {
  it('devolve null com a entrada fechada, sem consultar o banco', async () => {
    const admin = {
      from: () => {
        throw new Error('não deveria consultar o banco')
      },
    } as never

    await expect(
      getRetroEntryTreinos(admin, { orgId: ORG, studentId: 'a1', today: '2027-02-01' }),
    ).resolves.toBeNull()
  })

  it('dentro do prazo devolve os treinos do aluno', async () => {
    const fake = makeFakeAdmin({
      attendance: [att('a1', '2026-09-01'), att('a1', '2026-09-02'), att('a1', '2026-09-02')],
      checkins: [{ student_id: 'a1', checkin_date: '2026-09-03' }],
    })

    const treinos = await getRetroEntryTreinos(fake.client, {
      orgId: ORG,
      studentId: 'a1',
      today: '2027-01-31',
    })

    // 3 dias distintos (a presença repetida no dia 2 não conta duas vezes).
    expect(treinos).toBe(3)
    // Lê só o aluno em questão, na academia certa.
    expect(fake.filterValue('attendance', 'eq', 'student_id')).toBe('a1')
    expect(fake.filterValue('attendance', 'eq', 'organization_id')).toBe(ORG)
  })

  it('com a janela travada em 31/12, em janeiro lê até o fim do ano', async () => {
    const fake = makeFakeAdmin({})

    await getRetroEntryTreinos(fake.client, { orgId: ORG, studentId: 'a1', today: '2027-01-15' })

    expect(fake.filterValue('checkins', 'lte', 'checkin_date')).toBe('2026-12-31')
  })
})

describe('loadMyRetro', () => {
  // Nos dois testes abaixo o OUTRO lado está de pé (academia encontrada e cliente
  // admin pronto): se a trava testada sumisse, a execução seguiria até o banco e o
  // `createAdminClient` seria chamado. Sem isso, a trava seguinte (`!org`) devolveria
  // null do mesmo jeito e o teste passaria sem provar a trava que leva o nome.
  it('devolve null sem usuário logado', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    useAdmin({ profiles: [{ full_name: 'Maria' }] })

    await expect(loadMyRetro(TODAY)).resolves.toBeNull()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('devolve null sem academia ativa', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(null)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    useAdmin({ profiles: [{ full_name: 'Maria' }] })

    await expect(loadMyRetro(TODAY)).resolves.toBeNull()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('devolve null quando a academia não é encontrada', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(null)

    await expect(loadMyRetro(TODAY)).resolves.toBeNull()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('monta estatísticas, cartões com o primeiro nome e a marca da arena', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    const fake = useAdmin({
      profiles: [{ full_name: '  Maria Clara Souza ' }],
      attendance: [att('a1', '2026-09-01'), att('a1', '2026-09-08'), att('a1', '2026-09-15')],
    })

    const retro = await loadMyRetro(TODAY)

    expect(retro).not.toBeNull()
    expect(retro?.stats.treinos).toBe(3)
    expect(retro?.eligible).toBe(true)
    expect(retro?.arena).toEqual({ name: 'Arena Sol', logoUrl: 'https://x/logo.png', brandColor: '#a8834f' })
    expect(retro?.windowLabel).toBe('22 jul a 8 dez')
    expect(retro?.cards[0].eyebrow).toBe('Olá, Maria')
    expect(retro?.cards[0].headline).toContain('Arena Sol')
    // Só o aluno logado, na academia ativa; o perfil é lido pelo id dele.
    expect(fake.filterValue('attendance', 'eq', 'student_id')).toBe('a1')
    expect(fake.filterValue('attendance', 'eq', 'organization_id')).toBe(ORG)
    expect(fake.filterValue('profiles', 'eq', 'id')).toBe('a1')
  })

  it('com menos de 3 treinos não é elegível (mas ainda devolve os números)', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    useAdmin({
      profiles: [{ full_name: 'Maria' }],
      attendance: [att('a1', '2026-09-01'), att('a1', '2026-09-08')],
    })

    const retro = await loadMyRetro(TODAY)

    expect(retro?.stats.treinos).toBe(2)
    expect(retro?.eligible).toBe(false)
  })

  it('sem nome no perfil o cartão cai na abertura sem nome', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    useAdmin({ profiles: [], attendance: [att('a1', '2026-09-01')] })

    const retro = await loadMyRetro(TODAY)

    expect(retro?.cards[0].eyebrow).toBe('Sua retrospectiva')
  })

  it('não consulta o vínculo: aluno inativado mantém a retrospectiva', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    const fake = useAdmin({ profiles: [{ full_name: 'Maria' }], attendance: [att('a1', '2026-09-01')] })

    await loadMyRetro(TODAY)

    expect(fake.touched('memberships')).toBe(false)
  })

  it('o dia de hoje padrão vem de brtToday (a janela termina em hoje ou em 31/12)', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(getActiveOrgId).mockResolvedValue(ORG)
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    const fake = useAdmin({ profiles: [{ full_name: 'Maria' }] })

    await loadMyRetro()

    const to = fake.filterValue('checkins', 'lte', 'checkin_date')
    expect(to).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect((to as string) <= '2026-12-31').toBe(true)
  })
})

describe('loadOrgRetro', () => {
  it('devolve null sem contexto de staff', async () => {
    vi.mocked(getStaffContext).mockResolvedValue(null)

    await expect(loadOrgRetro(TODAY)).resolves.toBeNull()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('devolve null para quem não é dono (professor)', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'p1', organizationId: ORG, isOwner: false })
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)

    await expect(loadOrgRetro(TODAY)).resolves.toBeNull()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('devolve null quando a academia não é encontrada', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'd1', organizationId: ORG, isOwner: true })
    vi.mocked(getCurrentOrg).mockResolvedValue(null)

    await expect(loadOrgRetro(TODAY)).resolves.toBeNull()
  })

  it('dono recebe a arena inteira, com os nomes só em topStudents e na mesma ordem', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'd1', organizationId: ORG, isOwner: true })
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    const fake = useAdmin({
      // b1 treina 3 dias, a1 treina 2, c1 treina 1.
      attendance: [
        att('b1', '2026-09-01'),
        att('b1', '2026-09-02'),
        att('b1', '2026-09-03'),
        att('a1', '2026-09-01'),
        att('a1', '2026-09-02'),
        att('c1', '2026-09-01'),
      ],
      // c1 não tem perfil; a1 tem perfil sem nome.
      profiles: [
        { id: 'b1', full_name: 'Beatriz Lima' },
        { id: 'a1', full_name: null },
      ],
    })

    const retro = await loadOrgRetro(TODAY)

    expect(retro?.topStudents).toEqual([
      { name: 'Beatriz Lima', treinos: 3 },
      { name: 'Aluno sem nome', treinos: 2 },
      { name: 'Aluno sem nome', treinos: 1 },
    ])
    expect(retro?.stats.activeStudents).toBe(3)
    expect(retro?.arena).toEqual({ name: 'Arena Sol', logoUrl: 'https://x/logo.png', brandColor: '#a8834f' })
    expect(retro?.windowLabel).toBe('22 jul a 8 dez')
    // A imagem compartilhável não leva nome de aluno.
    expect(JSON.stringify(retro?.cards)).not.toContain('Beatriz')
    // Lê a academia toda (sem filtro de aluno), na academia do staff.
    expect(fake.hasFilter('attendance', 'eq', 'student_id')).toBe(false)
    expect(fake.hasFilter('self_checkins', 'eq', 'student_id')).toBe(false)
    expect(fake.hasFilter('checkins', 'eq', 'student_id')).toBe(false)
    expect(fake.filterValue('attendance', 'eq', 'organization_id')).toBe(ORG)
  })

  it('sem ninguém treinando não consulta perfis', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'd1', organizationId: ORG, isOwner: true })
    vi.mocked(getCurrentOrg).mockResolvedValue(ORG_ROW as never)
    const fake = useAdmin({})

    const retro = await loadOrgRetro(TODAY)

    expect(retro?.topStudents).toEqual([])
    expect(fake.touched('profiles')).toBe(false)
  })
})
