'use server'
// features/espacos/actions.ts
// Cadastro de espaços. Só as quatro actions são exportadas: em arquivo
// 'use server' tudo que se exporta vira endpoint público.
import { revalidatePath } from 'next/cache'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { normalizeSportsForOrg } from '@/lib/arenas/sports'
import { normalizeOpeningHours } from '@/lib/espacos/openingHours'
import { canDeactivateSpace } from '@/lib/espacos/intervals'
import type { SpaceKind } from '@/types'

interface SpaceInput {
  kind: SpaceKind
  name: string
  sports: string[]
  covered: boolean
  lighting: boolean
  capacity_people: number | null
  opening_hours: unknown
  photo_url: string | null
  photo_360_url: string | null
}

const OWNER_ONLY = 'Só o dono da arena cadastra espaços.'

async function ownerOrgId(): Promise<string | null> {
  const ctx = await getStaffContext()
  return ctx?.isOwner ? ctx.organizationId : null
}

function refresh() {
  revalidatePath('/admin/agenda/espacos')
  revalidatePath('/admin/agenda')
}

async function buildRow(orgId: string, input: SpaceInput) {
  const name = (input.name ?? '').trim()
  if (name.length < 1 || name.length > 40) return { error: 'O nome precisa ter de 1 a 40 caracteres.' as const }
  if (input.kind !== 'court' && input.kind !== 'other') return { error: 'Tipo de espaço inválido.' as const }
  const hours = normalizeOpeningHours(input.opening_hours)
  if (!hours.ok) return { error: hours.error }

  let capacity: number | null = null
  if (input.kind === 'other' && input.capacity_people != null) {
    const n = Number(input.capacity_people)
    if (!Number.isInteger(n) || n < 1 || n > 10000) return { error: 'Capacidade inválida.' as const }
    capacity = n
  }

  let sports: string[] = []
  if (input.kind === 'court') {
    const { data: org } = await createAdminClient().from('organizations').select('sports').eq('id', orgId).single()
    sports = normalizeSportsForOrg(input.sports, (org?.sports as string[] | null) ?? null)
  }

  return {
    row: {
      kind: input.kind,
      name,
      sports,
      covered: input.kind === 'court' ? !!input.covered : false,
      lighting: input.kind === 'court' ? !!input.lighting : false,
      capacity_people: capacity,
      opening_hours: hours.value,
      photo_url: input.photo_url || null,
      photo_360_url: input.photo_360_url || null,
    },
  }
}

export async function createSpace(input: SpaceInput): Promise<{ error?: string; id?: string }> {
  const orgId = await ownerOrgId()
  if (!orgId) return { error: OWNER_ONLY }
  const built = await buildRow(orgId, input)
  if ('error' in built) return { error: built.error }

  const admin = createAdminClient()
  const { data: last } = await admin
    .from('spaces')
    .select('number')
    .eq('organization_id', orgId)
    .order('number', { ascending: false })
    .limit(1)
    .maybeSingle()
  const number = ((last?.number as number | undefined) ?? 0) + 1

  const { data, error } = await admin
    .from('spaces')
    .insert({ ...built.row, organization_id: orgId, number, sort_order: number })
    .select('id')
    .single()
  if (error) {
    // Dois cadastros simultâneos pegam o mesmo número: o índice único recusa.
    return { error: error.code === '23505' ? 'Outro espaço foi criado ao mesmo tempo. Tente de novo.' : 'Erro ao salvar o espaço.' }
  }
  refresh()
  return { id: data.id as string }
}

export async function updateSpace(id: string, input: SpaceInput): Promise<{ error?: string }> {
  const orgId = await ownerOrgId()
  if (!orgId) return { error: OWNER_ONLY }
  const built = await buildRow(orgId, input)
  if ('error' in built) return { error: built.error }

  const { error } = await createAdminClient()
    .from('spaces')
    .update(built.row)
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) return { error: 'Erro ao salvar o espaço.' }
  refresh()
  return {}
}

export async function setSpaceActive(id: string, active: boolean): Promise<{ error?: string }> {
  const orgId = await ownerOrgId()
  if (!orgId) return { error: OWNER_ONLY }
  const admin = createAdminClient()

  if (!active) {
    const { data: space } = await admin
      .from('spaces')
      .select('number')
      .eq('id', id)
      .eq('organization_id', orgId)
      .maybeSingle()
    if (!space) return { error: 'Espaço não encontrado.' }

    // Ocupação futura E molde ativo: a turma ou a recorrência que aponta para o número
    // geraria data nova no espaço desativado na próxima passada da grade.
    const [occ, cls, rec] = await Promise.all([
      admin
        .from('space_occupancies')
        .select('id', { count: 'exact', head: true })
        .eq('space_id', id)
        .eq('organization_id', orgId)
        // upper(period) > now() <=> o período NÃO está inteiro à esquerda (<<) de [agora, ∞).
        .not('period', 'sl', `["${new Date().toISOString()}",)`),
      admin
        .from('classes')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId)
        .eq('court', space.number)
        .eq('is_active', true),
      admin
        .from('dayuse_recurrences')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId)
        .eq('court', space.number)
        .eq('is_active', true),
    ])
    if (occ.error || cls.error || rec.error) return { error: 'Erro ao verificar o uso do espaço.' }
    const check = canDeactivateSpace({
      occupancies: occ.count ?? 0, classes: cls.count ?? 0, recurrences: rec.count ?? 0,
    })
    if (!check.ok) return { error: check.error }
  }

  const { error } = await admin
    .from('spaces')
    .update({ is_active: active })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) return { error: 'Erro ao atualizar o espaço.' }
  refresh()
  return {}
}

export async function reorderSpaces(ids: string[]): Promise<{ error?: string }> {
  const orgId = await ownerOrgId()
  if (!orgId) return { error: OWNER_ONLY }
  const admin = createAdminClient()
  const results = await Promise.all(
    ids.map((id, i) =>
      admin.from('spaces').update({ sort_order: i + 1 }).eq('id', id).eq('organization_id', orgId),
    ),
  )
  if (results.some((r) => r.error)) return { error: 'Erro ao reordenar os espaços.' }
  refresh()
  return {}
}
