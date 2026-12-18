// Modelo das seções do Perfil do aluno (puro e testado). `/perfil` virou lista e cada seção abre
// numa tela própria; a linha só existe se a seção se aplica àquele aluno, o que também vale para
// quem chega pela URL (a página dá 404 em vez de mostrar uma seção vazia).

export type ProfileSlug =
  | 'dados' | 'seguranca' | 'notificacoes' | 'genero' | 'saude'
  | 'plano' | 'pagamentos' | 'frequencia' | 'avaliacao' | 'esportes' | 'liga' | 'ferias' | 'parceiro' | 'dependentes'
  | 'agenda'

export interface ProfileFlags {
  /** Tem vínculo com a academia ativa. Sem ele só valem as seções de identidade. */
  hasMembership: boolean
  isDependent: boolean
  /** Wellhub/TotalPass: não tem plano próprio nem pagamento avulso para mostrar. */
  hasPartner: boolean
}

export interface ProfileItem {
  slug: ProfileSlug
  label: string
  hint: string
}

export interface ProfileGroup {
  title: string
  items: ProfileItem[]
}

interface Def extends ProfileItem {
  group: 'Minha conta' | 'Treino e plano' | 'Mais'
  /** Só identidade: vale mesmo sem vínculo com academia. */
  identity?: boolean
  applies?: (f: ProfileFlags) => boolean
}

const DEFS: Def[] = [
  { group: 'Minha conta', identity: true, slug: 'dados', label: 'Dados pessoais', hint: 'Nome, telefone e nascimento' },
  { group: 'Minha conta', identity: true, slug: 'seguranca', label: 'Conta e segurança', hint: 'E-mail de acesso e senha' },
  { group: 'Minha conta', identity: true, slug: 'notificacoes', label: 'Notificações', hint: 'Avisos no celular' },
  { group: 'Minha conta', identity: true, slug: 'genero', label: 'Gênero', hint: 'Usado nas categorias de torneio' },
  { group: 'Minha conta', identity: true, slug: 'saude', label: 'Ficha médica', hint: 'Contato de emergência e saúde' },
  { group: 'Treino e plano', slug: 'plano', label: 'Plano e créditos', hint: 'Seu plano e créditos extras' },
  { group: 'Treino e plano', slug: 'pagamentos', label: 'Pagamentos', hint: 'Histórico de cobranças', applies: (f) => !f.hasPartner },
  { group: 'Treino e plano', slug: 'frequencia', label: 'Minha frequência', hint: 'Treinos no mês e no ano' },
  { group: 'Treino e plano', slug: 'avaliacao', label: 'Minha avaliação', hint: 'Notas do professor e seu nível', applies: (f) => !f.isDependent },
  { group: 'Treino e plano', slug: 'esportes', label: 'Meus esportes', hint: 'De quais rankings você participa' },
  { group: 'Treino e plano', slug: 'liga', label: 'Liga', hint: 'Privacidade no ranking' },
  { group: 'Treino e plano', slug: 'ferias', label: 'Férias', hint: 'Pausar a cobrança por um período' },
  { group: 'Treino e plano', slug: 'parceiro', label: 'Acesso por parceiro', hint: 'ID do Wellhub ou TotalPass', applies: (f) => !f.isDependent },
  { group: 'Treino e plano', slug: 'dependentes', label: 'Dependentes', hint: 'Cadastro de filhos (Kids)', applies: (f) => !f.isDependent },
  { group: 'Mais', slug: 'agenda', label: 'Agenda externa', hint: 'Aulas no Google, Apple ou Outlook' },
]

function visible(d: Def, f: ProfileFlags): boolean {
  if (!f.hasMembership && !d.identity) return false
  return d.applies ? d.applies(f) : true
}

export function buildProfileGroups(flags: ProfileFlags): ProfileGroup[] {
  const groups: ProfileGroup[] = []
  for (const d of DEFS) {
    if (!visible(d, flags)) continue
    let g = groups.find((x) => x.title === d.group)
    if (!g) groups.push((g = { title: d.group, items: [] }))
    g.items.push({ slug: d.slug, label: d.label, hint: d.hint })
  }
  return groups
}

export function isProfileSlugAvailable(slug: string, flags: ProfileFlags): slug is ProfileSlug {
  return DEFS.some((d) => d.slug === slug && visible(d, flags))
}
