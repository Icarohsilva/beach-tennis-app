// lib/nav/studentNav.ts
// Modelo ÚNICO da navegação do aplicativo do aluno: a barra de baixo (pílula), os atalhos da
// folha "Mais" e a regra de qual item está ativo. Puro e serializável de propósito (o layout, que
// é Server Component, monta o modelo e o entrega ao componente de cliente): por isso o ícone é um
// NOME, e quem desenha converte (`components/nav/studentNavIcons.ts`).
import { isNavActive } from './adminNav'

export type StudentNavIconName =
  | 'home' | 'calendar' | 'map' | 'trophy' | 'compass' | 'user' | 'swords'
  | 'wallet' | 'sparkles' | 'wrench' | 'shield' | 'grid'

export interface StudentNavItem {
  href: string
  label: string
  icon: StudentNavIconName
  /** Valor do `data-tour` (ver lib/tour/steps.ts). */
  tour?: string
  /** Outras rotas que também acendem este item (o day use é da Arena). */
  alsoActiveOn?: string[]
}

export interface StudentNav {
  bar: StudentNavItem[]
  /** Tem o botão "Mais" depois dos itens da barra. */
  hasMore: boolean
  /** Atalhos da grade da folha. O Perfil não entra: o cabeçalho da folha já leva a ele. */
  more: StudentNavItem[]
}

/** Destino da linha "Ver meu perfil" da folha. Ativa o Mais. */
export const PROFILE_HREF = '/perfil'

const STUDENT_BAR: StudentNavItem[] = [
  { href: '/home', label: 'Home', icon: 'home' },
  { href: '/agenda', label: 'Agenda', icon: 'calendar', tour: 'tour-aluno-agenda' },
  { href: '/torneios', label: 'Arena', icon: 'map', tour: 'tour-aluno-arena', alsoActiveOn: ['/agendar/dayuse'] },
  { href: '/liga/duelos', label: 'Duelos', icon: 'swords' },
]

// Quem não é aluno (conta livre ou só atleta) não tem turma, plano nem ranking: Home, Agenda e
// Liga seriam telas vazias. O que ele tem é descobrir arena, acompanhar torneios e duelar (o duelo
// é global, não depende de academia). Por isso o Duelos é a aba da barra para TODOS, e a Liga
// (ranking da academia) fica no Mais.
const VISITOR_BAR: StudentNavItem[] = [
  { href: '/explorar', label: 'Explorar', icon: 'compass' },
  { href: '/torneios', label: 'Arena', icon: 'map', alsoActiveOn: ['/agendar/dayuse'] },
  { href: '/liga/duelos', label: 'Duelos', icon: 'swords' },
  { href: PROFILE_HREF, label: 'Perfil', icon: 'user' },
]

const MORE_ITEMS: StudentNavItem[] = [
  { href: '/explorar', label: 'Explorar', icon: 'compass' },
  { href: '/liga', label: 'Liga', icon: 'trophy' },
  { href: '/financeiro', label: 'Financeiro', icon: 'wallet' },
  { href: '/retrospectiva', label: 'Retrospectiva', icon: 'sparkles' },
  { href: '/ferramentas', label: 'Ferramentas', icon: 'wrench' },
]

export function buildStudentNav(opts: { isStudent: boolean; isStaff: boolean; isPlatformAdmin: boolean }): StudentNav {
  if (!opts.isStudent) return { bar: VISITOR_BAR, hasMore: false, more: [] }
  const more = [...MORE_ITEMS]
  if (opts.isStaff) more.push({ href: '/admin/dashboard', label: 'Painel da academia', icon: 'shield' })
  if (opts.isPlatformAdmin) more.push({ href: '/super-admin', label: 'Plataforma', icon: 'grid' })
  return { bar: STUDENT_BAR, hasMore: true, more }
}

/**
 * Índice do item aceso. `bar.length` = o Mais (qualquer rota fora da barra, no aluno);
 * `-1` = nenhum (visitante em rota fora da barra). Casa por SEGMENTO, não por prefixo.
 */
export function activeStudentIndex(nav: StudentNav, pathname: string): number {
  const i = nav.bar.findIndex((item) =>
    [item.href, ...(item.alsoActiveOn ?? [])].some((h) => isNavActive(h, pathname)),
  )
  if (i !== -1) return i
  return nav.hasMore ? nav.bar.length : -1
}
