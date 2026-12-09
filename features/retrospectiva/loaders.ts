// features/retrospectiva/loaders.ts
// Carregadores da Retrospectiva: juntam identidade, academia, leitura e as contas puras
// de `lib/retrospectiva` no que a página e a rota da imagem precisam.
//
// Identidade e academia vêm SEMPRE dos helpers memoizados de `lib/supabase/server.ts`
// (nunca `auth.getUser()` direto): a página, o layout e a rota da imagem partilham a
// mesma cascata de um request só.
import {
  createAdminClient,
  getActiveOrgId,
  getAuthUser,
  getCurrentOrg,
  getStaffContext,
} from '@/lib/supabase/server'
import { chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { brtToday } from '@/lib/utils/gridSchedule'
import { buildOrgCards, buildStudentCards, type RetroCard } from '@/lib/retrospectiva/cards'
import { formatWindowLabel } from '@/lib/retrospectiva/format'
import { ENTRY_UNTIL, MIN_TREINOS, retroWindow } from '@/lib/retrospectiva/period'
import {
  computeOrgStats,
  computeStudentStats,
  type OrgStats,
  type StudentStats,
} from '@/lib/retrospectiva/stats'
import { fetchRetroRows, type AdminClient } from './queries'

/** Marca da arena que vai no cartão: o que a imagem precisa para ficar com a cara dela. */
export interface ArenaBrand {
  name: string
  logoUrl: string | null
  brandColor: string | null
}

export interface MyRetro {
  stats: StudentStats
  cards: RetroCard[]
  /** Treinou o mínimo (`MIN_TREINOS`) para a Retrospectiva valer ser mostrada. */
  eligible: boolean
  arena: ArenaBrand
  windowLabel: string
}

export interface OrgRetro {
  stats: OrgStats
  /** Sem nome de aluno: é a imagem que o dono compartilha. */
  cards: RetroCard[]
  /** Os nomes só existem aqui, para a tela do dono (nunca na imagem). */
  topStudents: { name: string; treinos: number }[]
  arena: ArenaBrand
  windowLabel: string
}

/** Nome mostrado quando o perfil não existe ou está sem nome. */
const UNNAMED_STUDENT = 'Aluno sem nome'

function arenaBrandOf(org: { name: string; logo_url: string | null; brand_color: string | null }): ArenaBrand {
  return { name: org.name, logoUrl: org.logo_url, brandColor: org.brand_color }
}

/** Primeiro nome do cadastro ("Maria Clara Souza" → "Maria"); vazio quando não há nome. */
function firstNameOf(fullName: string | null | undefined): string {
  return (fullName ?? '').trim().split(/\s+/)[0] ?? ''
}

/**
 * Treinos do aluno para a porta de entrada da home, ou `null` quando a entrada já
 * fechou (depois de `ENTRY_UNTIL`) — nesse caso nem toca o banco.
 *
 * Quem decide se a porta aparece é a home, com `shouldShowEntry(treinos, today)`:
 * o `null` daqui só diz "não precisei olhar".
 */
export async function getRetroEntryTreinos(
  admin: AdminClient,
  args: { orgId: string; studentId: string; today: string },
): Promise<number | null> {
  if (args.today > ENTRY_UNTIL) return null
  const rows = await fetchRetroRows(admin, {
    orgId: args.orgId,
    window: retroWindow(args.today),
    studentId: args.studentId,
  })
  return computeStudentStats(rows, args.studentId).treinos
}

/**
 * Retrospectiva do aluno logado na academia ativa. `null` sem usuário, sem academia
 * ativa ou sem a academia (a rota da imagem responde 404).
 *
 * Não filtra o estado do vínculo: aluno inativado continua dono da própria
 * retrospectiva, é história dele.
 */
export async function loadMyRetro(today: string = brtToday(new Date())): Promise<MyRetro | null> {
  const user = await getAuthUser()
  if (!user) return null
  const orgId = await getActiveOrgId()
  if (!orgId) return null
  const org = await getCurrentOrg()
  if (!org) return null

  const admin = createAdminClient()
  const window = retroWindow(today)
  const [rows, profile] = await Promise.all([
    fetchRetroRows(admin, { orgId, window, studentId: user.id }),
    admin.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
  ])

  const stats = computeStudentStats(rows, user.id)
  const windowLabel = formatWindowLabel(window)
  return {
    stats,
    cards: buildStudentCards(stats, {
      firstName: firstNameOf(profile.data?.full_name),
      arenaName: org.name,
      windowLabel,
    }),
    eligible: stats.treinos >= MIN_TREINOS,
    arena: arenaBrandOf(org),
    windowLabel,
  }
}

/** Nomes dos alunos pelo id, em blocos de `IN_CHUNK_SIZE` (a lista vai na URL). */
async function readNames(admin: AdminClient, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  const blocks = await Promise.all(
    chunk(ids, IN_CHUNK_SIZE).map((block) =>
      admin.from('profiles').select('id, full_name').in('id', block),
    ),
  )
  for (const { data } of blocks) {
    for (const p of (data ?? []) as { id: string; full_name: string | null }[]) {
      const name = p.full_name?.trim()
      if (name) names.set(p.id, name)
    }
  }
  return names
}

/**
 * Retrospectiva da arena para o dono (ou co-dono). `null` sem contexto de staff, para
 * professor e quando a academia não é encontrada.
 *
 * Os nomes dos alunos só entram em `topStudents`: `buildOrgCards` recebe só números,
 * então a imagem compartilhável nunca leva nome de aluno.
 */
export async function loadOrgRetro(today: string = brtToday(new Date())): Promise<OrgRetro | null> {
  const staff = await getStaffContext()
  if (!staff || !staff.isOwner) return null
  const org = await getCurrentOrg()
  if (!org) return null

  const admin = createAdminClient()
  const window = retroWindow(today)
  const rows = await fetchRetroRows(admin, { orgId: staff.organizationId, window })

  const stats = computeOrgStats(rows)
  const windowLabel = formatWindowLabel(window)
  const names = await readNames(
    admin,
    stats.topStudents.map((s) => s.studentId),
  )

  return {
    stats,
    cards: buildOrgCards(stats, { arenaName: org.name, windowLabel }),
    topStudents: stats.topStudents.map((s) => ({
      name: names.get(s.studentId) ?? UNNAMED_STUDENT,
      treinos: s.treinos,
    })),
    arena: arenaBrandOf(org),
    windowLabel,
  }
}
