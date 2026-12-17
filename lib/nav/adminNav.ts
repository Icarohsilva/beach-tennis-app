// lib/nav/adminNav.ts
// Modelo ÚNICO da navegação do painel admin. Três consumidores o leem: o menu lateral do
// computador (`AdminSidebar`), a barra de baixo + folha "Mais" do celular (`AdminBottomNav`) e o
// tour guiado (pelo `data-tour` de cada item). Item novo entra AQUI, com a `area` que o
// `canAccessArea` já conhece; esconder item do professor é decisão de `lib/org/permissions.ts`,
// nunca deste arquivo.
//
// Puro e serializável de propósito (sem React): o layout, que é Server Component, monta o
// `AdminNav` e o entrega aos componentes de cliente. Por isso o ícone é um NOME, não o
// componente; quem desenha converte (`components/nav/adminNavIcons.ts`).
import { canAccessArea, type AdminArea } from '@/lib/org/permissions'

export type AdminNavGroupId = 'operacao' | 'negocio' | 'comunidade' | 'academia'

export type AdminNavIconName =
  | 'home' | 'users' | 'grid' | 'calendar' | 'wallet' | 'chart' | 'heart'
  | 'trophy' | 'medal' | 'sparkles' | 'bell' | 'plug' | 'settings' | 'shield'

export interface AdminNavChild {
  href: string
  label: string
}

export interface AdminNavItem {
  href: string
  label: string
  area: AdminArea
  group: AdminNavGroupId
  icon: AdminNavIconName
  /** Rótulo curto da barra do celular. Presente = o item mora na barra. */
  barLabel?: string
  /** Valor do `data-tour` (ver lib/tour/steps.ts). */
  tour?: string
  /** Abas que o menu lateral abre quando a rota está dentro do item. */
  children?: AdminNavChild[]
  /** Item do adicional de quadras: só aparece para a academia que o tem (`hasCourts`). */
  needsCourts?: boolean
}

export interface AdminNavGroup {
  id: AdminNavGroupId
  label: string
  items: AdminNavItem[]
}

export interface AdminNav {
  groups: AdminNavGroup[]
  /** Os itens da barra do celular, na ordem; igual para dono e professor. */
  bar: AdminNavItem[]
}

/**
 * As abas do Financeiro. Moram aqui (e não no `FinanceiroSubnav`) porque o menu lateral
 * mostra as MESMAS abas quando a rota está em /admin/financeiro*: duas listas divergiriam.
 */
export const FINANCEIRO_TABS: AdminNavChild[] = [
  { href: '/admin/financeiro', label: 'Visão geral' },
  { href: '/admin/financeiro/cobranca', label: 'Cobrança' },
  { href: '/admin/financeiro/day-use', label: 'Day use' },
  { href: '/admin/financeiro/planos', label: 'Planos e preços' },
  { href: '/admin/financeiro/integracoes', label: 'Integrações' },
]

const GROUPS: { id: AdminNavGroupId; label: string }[] = [
  { id: 'operacao', label: 'Operação' },
  { id: 'negocio', label: 'Negócio' },
  { id: 'comunidade', label: 'Comunidade' },
  { id: 'academia', label: 'Academia' },
]

// A ordem desta tabela É a ordem do menu. `area` é a chave de `canAccessArea` (Grade e Agenda
// de quadras compartilham 'aulas', como sempre).
const ITEMS: AdminNavItem[] = [
  { href: '/admin/dashboard', label: 'Dashboard', area: 'dashboard', group: 'operacao', icon: 'home', barLabel: 'Início', tour: 'tour-admin-dashboard' },
  { href: '/admin/alunos', label: 'Alunos', area: 'alunos', group: 'operacao', icon: 'users', barLabel: 'Alunos', tour: 'tour-admin-cadastro' },
  { href: '/admin/grade', label: 'Grade de aulas', area: 'aulas', group: 'operacao', icon: 'grid', barLabel: 'Grade' },
  { href: '/admin/agenda', label: 'Agenda de quadras', area: 'aulas', group: 'operacao', icon: 'calendar', barLabel: 'Quadras' },
  { href: '/admin/aluguel', label: 'Aluguel de quadras', area: 'aluguel', group: 'operacao', icon: 'wallet', needsCourts: true },
  { href: '/admin/financeiro', label: 'Financeiro', area: 'financeiro', group: 'negocio', icon: 'wallet', tour: 'tour-admin-financeiro', children: FINANCEIRO_TABS },
  { href: '/admin/relatorios', label: 'Relatórios', area: 'relatorios', group: 'negocio', icon: 'chart' },
  { href: '/admin/wellhub', label: 'Controle Wellhub', area: 'wellhub', group: 'negocio', icon: 'heart' },
  { href: '/admin/torneios', label: 'Torneios', area: 'torneios', group: 'comunidade', icon: 'trophy', tour: 'tour-admin-torneios' },
  { href: '/admin/liga', label: 'Liga', area: 'liga', group: 'comunidade', icon: 'medal' },
  { href: '/admin/retrospectiva', label: 'Retrospectiva', area: 'retrospectiva', group: 'comunidade', icon: 'sparkles' },
  { href: '/admin/notificacoes', label: 'Notificações', area: 'notificacoes', group: 'comunidade', icon: 'bell' },
  { href: '/admin/integracoes', label: 'Integrações', area: 'integracoes', group: 'academia', icon: 'plug' },
  { href: '/admin/configuracoes', label: 'Configurações', area: 'configuracoes', group: 'academia', icon: 'settings', tour: 'tour-admin-config' },
  { href: '/admin/equipe', label: 'Equipe', area: 'equipe', group: 'academia', icon: 'shield' },
]

/**
 * O menu que ESTA pessoa vê. Academia bloqueada (`allowed: false`) fica sem item nenhum: o
 * gate por página (lib/billing/guard.ts) é quem tranca de fato, esconder o menu é a parte
 * visível. Grupo que fica sem item some.
 */
export function buildAdminNav(opts: { isOwner: boolean; allowed: boolean; hasCourts?: boolean }): AdminNav {
  if (!opts.allowed) return { groups: [], bar: [] }

  const visiveis = ITEMS.filter((i) => (!i.needsCourts || opts.hasCourts) && canAccessArea(i.area, opts.isOwner))
  const groups = GROUPS.map((g) => ({ ...g, items: visiveis.filter((i) => i.group === g.id) })).filter(
    (g) => g.items.length > 0,
  )
  return { groups, bar: visiveis.filter((i) => i.barLabel) }
}

/**
 * A rota está dentro do item? Casa por SEGMENTO: `/admin/alunos/123` é Alunos, mas
 * `/admin/liga2` não é Liga e `/admin/financeiro/integracoes` não é Integrações.
 */
export function isNavActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(href + '/')
}

/** Aba ativa do Financeiro: a visão geral só na raiz, as outras por segmento. */
export function isFinanceiroTabActive(href: string, pathname: string): boolean {
  return href === '/admin/financeiro' ? pathname === href : isNavActive(href, pathname)
}

/** O `href` do item da barra que contém a rota, ou `null` quando é o Mais que assume. */
export function activeBarHref(bar: AdminNavItem[], pathname: string): string | null {
  return bar.find((i) => isNavActive(i.href, pathname))?.href ?? null
}
