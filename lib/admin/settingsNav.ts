// Modelo das Configurações do admin (puro e testado). A página única de 11 blocos virou um hub:
// 6 seções ficam aqui e 5 blocos mudaram para a tela a que pertencem (ver o spec de menus).

export type SettingsSlug =
  | 'creditos'
  | 'grade'
  | 'recesso'
  | 'presenca'
  | 'personalizacao'
  | 'vitrine'
  | 'conta'

export interface SettingsItem {
  slug: SettingsSlug
  label: string
  hint: string
}

export interface SettingsGroup {
  title: string
  items: SettingsItem[]
}

export const DEFAULT_SETTINGS_SLUG: SettingsSlug = 'personalizacao'

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: 'Academia',
    items: [
      { slug: 'personalizacao', label: 'Personalização', hint: 'Logo e cor da academia' },
      { slug: 'vitrine', label: 'Vitrine pública', hint: 'Como a arena aparece no diretório' },
    ],
  },
  {
    title: 'Aulas e presença',
    items: [
      { slug: 'creditos', label: 'Créditos e cancelamento', hint: 'Validade, janela e cota' },
      { slug: 'grade', label: 'Grade automática', hint: 'Gerar a semana sozinho' },
      { slug: 'recesso', label: 'Recesso da arena', hint: 'Fechar por um período (férias)' },
      { slug: 'presenca', label: 'Presença pelo aluno', hint: 'Confirmação por localização' },
    ],
  },
  {
    title: 'Conta',
    items: [{ slug: 'conta', label: 'Zona de risco', hint: 'Solicitar exclusão da conta' }],
  },
]

// `slug` é o nome antigo do bloco, para link salvo continuar levando ao lugar certo.
export const MOVED_SETTINGS: { label: string; href: string; slug: string }[] = [
  { slug: 'cobranca', label: 'Cobrança de aulas avulsas', href: '/admin/financeiro/cobranca' },
  { slug: 'wellhub-app', label: 'Check-in Wellhub pelo app', href: '/admin/wellhub' },
  { slug: 'video', label: 'Vídeo das quadras', href: '/admin/integracoes' },
  { slug: 'liga', label: 'Pesos e cortes da Liga', href: '/admin/liga' },
  { slug: 'torneios', label: 'Desconto progressivo de torneios', href: '/admin/torneios' },
]

const SLUGS = new Set<string>(SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.slug)))

export function isSettingsSlug(s: string): s is SettingsSlug {
  return SLUGS.has(s)
}

export function movedDestination(slug: string): string | null {
  return MOVED_SETTINGS.find((m) => m.slug === slug)?.href ?? null
}
