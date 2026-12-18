// components/nav/studentNavIcons.ts
// O modelo (`lib/nav/studentNav.ts`) guarda o ícone como NOME para continuar puro e serializável.
import {
  CalendarDays,
  Compass,
  House,
  LayoutGrid,
  MapPin,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  User,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { StudentNavIconName } from '@/lib/nav/studentNav'

export const STUDENT_NAV_ICONS: Record<StudentNavIconName, LucideIcon> = {
  home: House,
  calendar: CalendarDays,
  map: MapPin,
  trophy: Trophy,
  compass: Compass,
  user: User,
  wallet: Wallet,
  sparkles: Sparkles,
  wrench: Wrench,
  shield: ShieldCheck,
  grid: LayoutGrid,
  swords: Swords,
}
