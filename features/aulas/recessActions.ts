'use server'
// features/aulas/recessActions.ts
// Recesso da arena (férias coletivas): o dono marca um período em que a academia fecha.
//
// Criar o recesso faz três coisas, nesta ordem:
//  1. grava o período (org_recesses) e um feriado por dia (org_holidays.recess_id) — é isso
//     que faz a geração da grade, a agenda do aluno e o aluguel de quadra respeitarem o
//     recesso sem código novo;
//  2. cancela as aulas JÁ geradas no período (recessCancel.ts): devolve crédito, isenta a
//     cota e avisa cada aluno uma vez só;
//  3. se o prazo da função acabar antes de terminar, devolve `remaining` e a tela oferece
//     "Continuar" (continueRecess), que retoma sem estornar duas vezes.
//
// Desfazer o recesso apaga os dias e NÃO reabre aula: a próxima geração da grade (que já
// reabre aula cancelada) devolve a aula aos fixos, e o admin decide o que gerar de volta.
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { brtToday } from '@/lib/utils/gridSchedule'
import { requireOwnerAction } from './authGuards'
import { cancelRecessSessions, countRecessImpact, type RecessCancelResult } from './recessCancel'
import { recessDates, recessesOverlap, validateRecess } from '@/lib/aulas/recess'

function revalidateAgendas() {
  revalidatePath('/admin/configuracoes/recesso')
  revalidatePath('/admin/dashboard')
  revalidatePath('/admin/grade')
  revalidatePath('/home')
  revalidatePath('/agenda')
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** O que vai acontecer, para o admin confirmar sabendo: quantas aulas e reservas caem no período. */
export async function previewRecess(input: {
  name: string
  start: string
  end: string
}): Promise<{ error?: string; sessions?: number; bookings?: number; days?: number }> {
  const { orgId, error } = await requireOwnerAction()
  if (error) return { error }

  const check = validateRecess(input, brtToday(new Date()))
  if (!check.ok) return { error: check.error }

  const clash = await findOverlap(orgId, input.start, input.end)
  if (clash) return { error: clash }

  const impact = await countRecessImpact(createAdminClient(), { orgId, start: input.start, end: input.end })
  return { ...impact, days: check.days }
}

async function findOverlap(orgId: string, start: string, end: string, ignoreId?: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from('org_recesses')
    .select('id, name, start_date, end_date')
    .eq('organization_id', orgId)
    .lte('start_date', end)
    .gte('end_date', start)
  for (const r of (data ?? []) as { id: string; name: string; start_date: string; end_date: string }[]) {
    if (r.id === ignoreId) continue
    if (recessesOverlap({ start, end }, { start: r.start_date, end: r.end_date })) {
      return `Já existe um recesso nestas datas (${r.name}). Ajuste as datas ou desfaça o outro primeiro.`
    }
  }
  return null
}

export async function createRecess(input: {
  name: string
  start: string
  end: string
}): Promise<{ error?: string; recessId?: string; result?: RecessCancelResult }> {
  const { userId, orgId, error } = await requireOwnerAction()
  if (error) return { error }

  const check = validateRecess(input, brtToday(new Date()))
  if (!check.ok) return { error: check.error }

  const clash = await findOverlap(orgId, input.start, input.end)
  if (clash) return { error: clash }

  const admin = createAdminClient()
  const { data: created, error: insErr } = await admin
    .from('org_recesses')
    .insert({ organization_id: orgId, name: check.name, start_date: input.start, end_date: input.end, created_by: userId })
    .select('id')
    .single()
  if (insErr || !created) return { error: 'Não foi possível salvar o recesso. Tente novamente.' }
  const recessId = (created as { id: string }).id

  // Um feriado por dia. Dia que a academia já tinha marcado como feriado fica como está
  // (continua dela, e sobrevive se o recesso for desfeito); só entram os dias que faltam.
  const days = recessDates(input.start, input.end)
  const { data: existing } = await admin
    .from('org_holidays')
    .select('date')
    .eq('organization_id', orgId)
    .gte('date', input.start)
    .lte('date', input.end)
  const taken = new Set(((existing ?? []) as { date: string }[]).map((r) => r.date))
  const rows = days
    .filter((d) => !taken.has(d))
    .map((date) => ({ organization_id: orgId, date, name: check.name, created_by: userId, recess_id: recessId }))
  if (rows.length > 0) {
    const { error: holErr } = await admin.from('org_holidays').insert(rows)
    if (holErr) {
      // Sem os dias a geração continuaria criando aula no período: desfaz o registro.
      await admin.from('org_recesses').delete().eq('id', recessId).eq('organization_id', orgId)
      return { error: 'Não foi possível marcar os dias do recesso. Nada foi alterado, tente novamente.' }
    }
  }

  const result = await cancelRecessSessions(admin, {
    orgId,
    name: check.name,
    start: input.start,
    end: input.end,
  })

  revalidateAgendas()
  return { recessId, result }
}

/** Retoma o cancelamento de um recesso que estourou o prazo da função. Seguro rodar de novo. */
export async function continueRecess(recessId: string): Promise<{ error?: string; result?: RecessCancelResult }> {
  const { orgId, error } = await requireOwnerAction()
  if (error) return { error }
  if (!UUID_RE.test(recessId)) return { error: 'Recesso inválido.' }

  const admin = createAdminClient()
  const { data: recess } = await admin
    .from('org_recesses')
    .select('id, name, start_date, end_date')
    .eq('id', recessId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!recess) return { error: 'Recesso não encontrado.' }
  const r = recess as { name: string; start_date: string; end_date: string }

  const result = await cancelRecessSessions(admin, { orgId, name: r.name, start: r.start_date, end: r.end_date })
  revalidateAgendas()
  return { result }
}

/**
 * Desfaz o recesso: apaga o período e os dias dele (feriados que a academia marcou à parte
 * ficam). Não reabre aula nem gera: depois disso a geração da grade volta a criar aula nos
 * dias livres e reabre as canceladas.
 */
export async function removeRecess(recessId: string): Promise<{ error?: string }> {
  const { orgId, error } = await requireOwnerAction()
  if (error) return { error }
  if (!UUID_RE.test(recessId)) return { error: 'Recesso inválido.' }

  const { error: delErr } = await createAdminClient()
    .from('org_recesses')
    .delete()
    .eq('id', recessId)
    .eq('organization_id', orgId)
  if (delErr) return { error: 'Não foi possível desfazer o recesso. Tente novamente.' }

  revalidateAgendas()
  return {}
}
