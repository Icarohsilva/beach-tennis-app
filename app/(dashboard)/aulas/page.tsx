// app/(dashboard)/aulas/page.tsx
// A antiga aba "Aulas" deixou de existir: a agenda agora vive em /agenda (aba "Agenda" da barra)
// e a aba "Arena" é torneios + day use. Mantemos a rota como redirect para não quebrar
// atalhos/links antigos (inclusive revalidatePath).
import { redirect } from 'next/navigation'

export default function AulasPage() {
  redirect('/home')
}
