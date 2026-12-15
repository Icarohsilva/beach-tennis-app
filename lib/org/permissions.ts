// lib/org/permissions.ts
// Áreas do painel admin e regra de acesso por papel de staff.
// Dono (owner) acessa tudo; professor NÃO acessa financeiro/configurações/equipe.
export type AdminArea =
  | 'dashboard' | 'aulas' | 'alunos' | 'notificacoes' | 'torneios'
  | 'financeiro' | 'configuracoes' | 'equipe' | 'integracoes' | 'relatorios'
  // Controle Wellhub NÃO é owner-only: quem faz a chamada é o professor, e é ele
  // quem cria as pendências. A configuração de valor/limite dentro da tela é que
  // fica escondida de quem não é dono.
  | 'wellhub'
  // Liga também não é owner-only: quem reconhece o destaque da aula e lança o bônus
  // é o professor. Os pesos da pontuação ficam em Configurações, essa sim owner-only.
  | 'liga'
  // A Retrospectiva da arena é owner-only: o pedido foi "para o dono", e o professor não
  // precisa publicar o resultado da arena (nem ver os nomes dos alunos mais assíduos).
  | 'retrospectiva'
  // Aluguel de quadras (preços, cupons, baixa, cancelamento): dinheiro da arena, só do dono.
  // O professor vê os blocos de aluguel na agenda, sem tocar.
  | 'aluguel'

const OWNER_ONLY: AdminArea[] = ['financeiro', 'configuracoes', 'equipe', 'retrospectiva', 'aluguel']

export function canAccessArea(area: AdminArea, isOwner: boolean): boolean {
  return isOwner || !OWNER_ONLY.includes(area)
}
