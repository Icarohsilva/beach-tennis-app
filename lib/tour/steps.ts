import type { TourVariant } from './autostart'

export interface TourStep {
  element?: string
  /**
   * Só no celular do admin: o alvo mora na folha "Mais" (Torneios, Financeiro, Configurações),
   * que fica fechada até o tour pedir. Passo sem este campo tem o alvo na barra de baixo (ou
   * não tem alvo), e o tour fecha a folha para ele não ficar por cima do destaque.
   */
  menu?: 'mais'
  popover: { title: string; description: string }
}

const ALUNO_STEPS: TourStep[] = [
  {
    popover: {
      title: 'Bem-vindo(a)! 👋',
      description: 'Esse é o seu painel. Vou te mostrar rapidinho como tudo funciona.',
    },
  },
  {
    element: '[data-tour="tour-aluno-agenda"]',
    popover: {
      title: 'Agenda',
      description:
        'As aulas da semana e o calendário do mês ficam aqui. Toque numa aula para entrar, sair ou ver quem vai.',
    },
  },
  {
    element: '[data-tour="tour-aluno-arena"]',
    popover: {
      title: 'Arena',
      description: 'Os torneios da sua academia e o Day Use (quadra avulsa).',
    },
  },
  {
    element: '[data-tour="tour-aluno-progresso"]',
    popover: {
      title: 'Seu progresso',
      description: 'Acompanhe aqui seus créditos, aulas na semana e seu nível.',
    },
  },
  {
    element: '[data-tour="tour-aluno-mais"]',
    popover: {
      title: 'Mais',
      description:
        'Perfil, Liga, Financeiro, Ferramentas e a Ajuda (?) ficam no Mais. Na Ajuda você reabre este tutorial e vê as perguntas frequentes.',
    },
  },
]

const ADMIN_STEPS: TourStep[] = [
  {
    element: '[data-tour="tour-admin-dashboard"]',
    popover: {
      title: 'Painel administrativo',
      description: 'O Início (Dashboard) traz a visão geral dos números da sua academia.',
    },
  },
  {
    element: '[data-tour="tour-admin-cadastro"]',
    popover: {
      title: 'Cadastros',
      description: 'Em Alunos e Grade você cadastra novos alunos e monta as turmas.',
    },
  },
  {
    element: '[data-tour="tour-admin-torneios"]',
    menu: 'mais',
    popover: {
      title: 'Torneios',
      description: 'Crie e gerencie torneios da sua academia por aqui.',
    },
  },
  {
    element: '[data-tour="tour-admin-financeiro"]',
    menu: 'mais',
    popover: {
      title: 'Relatórios e faturamento',
      description: 'Acompanhe receitas, pagamentos e relatórios no Financeiro.',
    },
  },
  {
    element: '[data-tour="tour-admin-config"]',
    menu: 'mais',
    popover: {
      title: 'Configurações',
      description: 'Ajuste as configurações gerais do sistema sempre que precisar.',
    },
  },
]

export function getTourSteps(variant: TourVariant): TourStep[] {
  return variant === 'aluno' ? ALUNO_STEPS : ADMIN_STEPS
}
