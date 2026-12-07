// O que falta pra uma academia nova terminar de se configurar. Puro: quem
// chama já trouxe as contagens prontas do banco.

export interface SetupChecklistCounts {
  activeClasses: number
  sessionsGenerated: number
  activeStudents: number
  billingOptions: number
}

export interface SetupChecklistItem {
  id: string
  label: string
  href: string
  done: boolean
}

export function buildSetupChecklist(counts: SetupChecklistCounts): SetupChecklistItem[] {
  return [
    {
      id: 'turma',
      label: 'Criar a primeira turma',
      href: '/admin/grade/nova-turma',
      done: counts.activeClasses > 0,
    },
    {
      id: 'grade',
      label: 'Gerar a grade da semana',
      href: '/admin/grade',
      done: counts.sessionsGenerated > 0,
    },
    {
      id: 'alunos',
      label: 'Cadastrar alunos',
      href: '/admin/alunos',
      done: counts.activeStudents > 0,
    },
    {
      id: 'planos',
      label: 'Definir valores de plano',
      href: '/admin/financeiro/planos',
      done: counts.billingOptions > 0,
    },
    {
      // Mesma condição de "alunos" de propósito: convidar só faz sentido
      // depois de ter alguém cadastrado pra convidar.
      id: 'convite',
      label: 'Convidar alunos pro app',
      href: '/admin/equipe',
      done: counts.activeStudents > 0,
    },
  ]
}

export function isSetupComplete(items: SetupChecklistItem[]): boolean {
  return items.every((item) => item.done)
}
