'use client'
// app/(public)/d/[id]/cadastrar/DayUseSignupForm.tsx
// Casca do formulário de conta do aplicativo (components/auth/AppOnlySignupForm.tsx)
// com o retorno para a página do day use.
import { AppOnlySignupForm } from '@/components/auth/AppOnlySignupForm'

export function DayUseSignupForm({ slotId, subtitle }: { slotId: string; subtitle: string }) {
  return <AppOnlySignupForm next={`/d/${slotId}`} subtitle={subtitle} />
}
