// components/nav/adminNavIcons.ts
// O modelo (`lib/nav/adminNav.ts`) guarda o ícone como NOME para continuar puro e serializável
// (o layout é Server Component e entrega o modelo a componentes de cliente). Quem desenha
// converte aqui, e os dois menus (lateral e folha "Mais") leem o MESMO mapa.
import {
  Bell,
  CalendarDays,
  ChartColumn,
  HeartPulse,
  House,
  LayoutGrid,
  Medal,
  Plug,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { AdminNavIconName } from '@/lib/nav/adminNav'

export const ADMIN_NAV_ICONS: Record<AdminNavIconName, LucideIcon> = {
  home: House,
  users: Users,
  grid: LayoutGrid,
  calendar: CalendarDays,
  wallet: Wallet,
  chart: ChartColumn,
  heart: HeartPulse,
  trophy: Trophy,
  medal: Medal,
  sparkles: Sparkles,
  bell: Bell,
  plug: Plug,
  settings: Settings,
  shield: ShieldCheck,
}
