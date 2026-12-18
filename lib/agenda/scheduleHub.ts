// lib/agenda/scheduleHub.ts
// As linhas do atalho "Agendar" da /agenda do aluno. É atalho, NÃO uma tela de agendamento: a
// antiga /agendar foi removida (era uma segunda porta para a mesma agenda, com menos informação)
// e o hub só aponta para onde cada coisa já se agenda. Por isso só oferece o que a arena tem: um
// grupo sem linhas some em vez de ficar vazio, e não existe "em breve" (a locação de quadra
// entra quando a fase 2 de Quadras existir).

export type HubAction = { kind: 'week' } | { kind: 'link'; href: string }

export interface HubRow {
  key: 'aula' | 'dayuse' | 'torneio'
  label: string
  hint: string
  action: HubAction
  icon: 'GraduationCap' | 'Sun' | 'Trophy'
}

export interface HubGroup {
  title: string
  rows: HubRow[]
}

export function buildScheduleHub(f: { dayUseAvailable: boolean }): HubGroup[] {
  const groups: HubGroup[] = [
    {
      title: 'Evolua',
      rows: [
        { key: 'aula', label: 'Aula', hint: 'Veja as turmas da semana e entre em uma', action: { kind: 'week' }, icon: 'GraduationCap' },
      ],
    },
    {
      title: 'Quadras e espaços',
      rows: f.dayUseAvailable
        ? [{ key: 'dayuse', label: 'Day use', hint: 'Reserve uma data de day use', action: { kind: 'link', href: '/agendar/dayuse' }, icon: 'Sun' }]
        : [],
    },
    {
      title: 'Competições',
      rows: [
        { key: 'torneio', label: 'Torneio', hint: 'Veja e inscreva-se nas competições', action: { kind: 'link', href: '/torneios' }, icon: 'Trophy' },
      ],
    },
  ]
  return groups.filter((g) => g.rows.length > 0)
}
