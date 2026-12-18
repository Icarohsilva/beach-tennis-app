// app/dev/responsivo/page.tsx
// Bancada de responsividade: renderiza os componentes que mais quebram em tela
// estreita com props FIXAS, sem tocar no Supabase.
//
// Existe porque o app inteiro depende de sessão + banco, então um teste que navegue
// nas rotas reais só roda com credencial. A bancada roda em qualquer lugar (CI,
// container limpo, máquina nova) e é o que `tests/responsive.spec.ts` mede: para
// cada bloco, em 320/375/414px, `scrollWidth <= clientWidth`.
//
// As fixtures são deliberadamente os PIORES casos, não casos médios: nome
// brasileiro comprido, moeda de 5 dígitos, rótulo de parceiro junto do "check-ins
// do mês", turma lotada. Fixture confortável não travaria regressão nenhuma.
//
// Barrada em produção: é ferramenta de desenvolvimento, não tela do produto.
import { notFound } from 'next/navigation'
import { HeroHeader } from '@/features/home/HeroHeader'
import { ClassCard } from '@/features/aulas/ClassCard'
import { CheckinProgressCard } from '@/components/ui/CheckinProgressCard'
import { StudentFrequencyCard } from '@/features/relatorios/StudentFrequencyCard'
import { LigaHero } from '@/features/liga/LigaHero'
import { StandingsTable } from '@/features/torneios/StandingsTable'
import { EventStat } from '@/features/torneios/EventStat'
import { StatCard } from '@/components/ui/StatCard'
import { DivisionRanking } from '@/features/liga/DivisionRanking'
import { Card } from '@/components/ui/Card'
import { PartnerTabs } from '@/app/(admin)/admin/wellhub/PartnerTabs'
import { UnmatchedCheckinList } from '@/app/(admin)/admin/wellhub/UnmatchedCheckinList'
import { Badge } from '@/components/ui/Badge'
import { UpdateBanner } from '@/components/pwa/UpdateBanner'
import { MatchScoreCard, type ScoreMatch } from '@/features/torneios/MatchScoreCard'
import { ExportMatchesButton } from '@/features/torneios/ExportMatchesButton'
import { matchesToSheet } from '@/lib/torneios/matchExport'
import { AgendaBench } from './AgendaBench'
import { RentalBench } from './RentalBench'
import { RetroCardView } from '@/features/retrospectiva/RetroCardView'
import { OrgRetroView } from '@/features/retrospectiva/OrgRetroView'
import { ShareCardButton } from '@/features/retrospectiva/ShareCardButton'
import { AdminBottomNav } from '@/components/nav/AdminBottomNav'
import { AdminSidebar } from '@/components/nav/AdminSidebar'
import { buildAdminNav } from '@/lib/nav/adminNav'
import { StudentBottomNav } from '@/components/nav/StudentBottomNav'
import { buildStudentNav } from '@/lib/nav/studentNav'
import { SettingsNavList } from '@/app/(admin)/admin/configuracoes/SettingsNavList'
import { TournamentTabs } from '@/features/torneios/TournamentTabs'
import { AgendaView } from '@/features/agenda/AgendaView'
import { HistoryList } from '@/features/agenda/HistoryList'
import { MedalsCard } from '@/features/liga/MedalsCard'
import { ScheduleHub } from '@/features/agenda/ScheduleHub'
import { buildScheduleHub } from '@/lib/agenda/scheduleHub'
import { ProfileList } from '@/app/(dashboard)/perfil/ProfileList'
import { buildProfileGroups, type ProfileSlug } from '@/lib/perfil/profileNav'
import { MovedNotice } from '@/app/(admin)/admin/configuracoes/MovedNotice'
// Só o tipo (apagado na compilação): o módulo traz o Supabase, e a bancada não pode tocá-lo.
import type { OrgRetro } from '@/features/retrospectiva/loaders'
import { buildOrgCards, buildStudentCards, type RetroCard } from '@/lib/retrospectiva/cards'
import type { OrgStats, StudentStats } from '@/lib/retrospectiva/stats'
import { HeadToHeadList } from '@/features/duelos/HeadToHeadList'
import { HeadToHeadDetail } from '@/features/duelos/HeadToHeadDetail'
import { MyConfrontosCard } from '@/features/duelos/MyConfrontosCard'
import { DuelosHome } from '@/features/duelos/DuelosHome'
import { NewDuelForm } from '@/features/duelos/NewDuelForm'
import { EnterDuelosForm } from '@/features/duelos/EnterDuelosForm'
import { SeatLinkPanel } from '@/features/duelos/SeatLinkPanel'
import { DuelPlayerCardView } from '@/features/duelos/PlayerSearchField'
import { DuelDetail } from '@/features/duelos/DuelDetail'
import type { DuelInfo, DuelSeatInfo, PendingItem } from '@/lib/duelos/duelView'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import type { Class, StandingRow } from '@/types'

export const dynamic = 'force-static'

// Nome longo de verdade: é ele que expõe a tabela auto-layout que ignorava o
// `truncate` e crescia além do card.
const NOME_LONGO = 'Maria Fernanda Albuquerque Cavalcanti'

const TURMA: Class = {
  id: 'c1',
  organization_id: 'org1',
  name: 'Beach Tennis Intermediário — Quadra Coberta',
  description: 'Turma com foco em fundamentos e jogo de fundo de quadra.',
  level: 'B',
  sport: 'beach_tennis',
  type: 'adult',
  gender_restriction: null,
  day_of_week: 1,
  start_time: '07:00',
  end_time: '08:00',
  max_students: 8,
  is_active: true,
  court: 1,
  teacher_id: null,
  teacher_class_value_cents: null,
  teacher_split_percent: null,
}

const STANDINGS: StandingRow[] = [
  { playerId: 'p1', played: 12, wins: 9, gamesFor: 108, gamesAgainst: 72, diff: 36, points: 27 },
  { playerId: 'p2', played: 12, wins: 7, gamesFor: 96, gamesAgainst: 84, diff: 12, points: 21 },
  { playerId: 'p3', played: 12, wins: 4, gamesFor: 78, gamesAgainst: 102, diff: -24, points: 12 },
]

const NOMES: Record<string, string> = {
  p1: NOME_LONGO,
  p2: 'João Pedro Gonçalves de Oliveira',
  p3: 'Ana',
}

// Os dois estados que mais apertam a linha da dupla: sem placar (com o botão
// de lançar) e confirmado (troféu + placar ao lado dos nomes).
const CONFRONTOS: ScoreMatch[] = [
  {
    id: 'm1',
    player1_id: 'p1', partner1_id: 'p2', player2_id: 'p3', partner2_id: 'p4',
    games1: null, games2: null, result_status: null, reported_by: null, played_at: null,
    player1: { full_name: NOME_LONGO },
    partner1: { full_name: 'Danielle da Silva Oliveira' },
    player2: { full_name: 'Wagner Eustaquio Franco Neto' },
    partner2: { full_name: 'João Pedro Gonçalves de Oliveira' },
  },
  {
    id: 'm2',
    player1_id: 'p5', partner1_id: 'p6', player2_id: 'p7', partner2_id: 'p8',
    games1: 6, games2: 4, result_status: 'confirmed', reported_by: 'p5',
    played_at: '2026-09-12T17:30:00Z',
    player1: { full_name: 'Lorrayne Parreiras Fonseca' },
    partner1: { full_name: 'Gabriella Duarte Almeida' },
    player2: { full_name: 'Ana Paula dos Santos' },
    partner2: { full_name: NOME_LONGO },
  },
]

const PLANILHA_CONFRONTOS = matchesToSheet(
  CONFRONTOS.map((m) => ({
    ...m,
    round: 1,
    group_label: null,
    side1: [m.player1?.full_name, m.partner1?.full_name],
    side2: [m.player2?.full_name, m.partner2?.full_name],
  })),
  { roundLabel: (r) => `Rodada ${r}`, unit: 'atleta' },
)

// ---------------------------------------------------------------------------
// Retrospectiva: o pior caso, montado pelos construtores REAIS de cartão
// ---------------------------------------------------------------------------
// Os cartões saem de `buildStudentCards`/`buildOrgCards` e são desenhados pelos componentes
// de produção (`RetroCardView`, `OrgRetroView`): nada aqui replica layout, então a bancada
// não tem como divergir do que o aluno e o dono veem. O que é fixture é só o DADO: nome de
// arena de 50 caracteres, número de 5 dígitos e o dia da semana mais comprido.

/** 50 caracteres. O nome da arena entra na manchete do resumo e da abertura. */
const ARENA_LONGA = 'Arena Beach Tennis e Vôlei de Praia Costa Azul S/A'
const JANELA = '22 jul a 8 dez'

const ALUNO_PIOR_CASO: StudentStats = {
  presencas: 12345,
  checkins: 12345,
  treinos: 12345,
  firstTrainingDate: '2026-01-05',
  // 3 = quarta-feira: nome por extenso de 12 letras no lugar de um número (só "segunda-feira",
  // com 13, é mais comprido); com a hora favorita são as duas estatísticas do cartão `ritmo`.
  favoriteWeekday: { weekday: 3, days: 40 },
  favoriteHour: { hour: 19, count: 30 },
  strongestMonth: { month: '2026-09', treinos: 20 },
  longestStreakWeeks: 12,
}

/**
 * Os cartões do aluno que mais apertam, cada um por um motivo: `resumo` empilha três
 * estatísticas de 5 dígitos sob manchete e nota; `ritmo` põe texto ("quarta-feira") onde
 * costuma ir número; `treinos` é o número isolado, no maior corpo do deck.
 */
const CARTOES_DECK: RetroCard[] = buildStudentCards(ALUNO_PIOR_CASO, {
  firstName: 'Maria',
  arenaName: ARENA_LONGA,
  windowLabel: JANELA,
}).filter((c) => c.kind === 'resumo' || c.kind === 'ritmo' || c.kind === 'treinos')

/** Nome de turma comprido de verdade: vira o valor do cartão "O ritmo" do dono. */
const TURMA_LONGA = 'Beach Tennis Intermediário — Quadra Coberta, turma das 7h'

const ALUNOS_ASSIDUOS = [
  { name: NOME_LONGO, treinos: 214 },
  { name: 'João Pedro Gonçalves de Oliveira', treinos: 198 },
  { name: 'Lorrayne Parreiras Fonseca', treinos: 187 },
  { name: 'Ana', treinos: 150 },
  { name: 'Wagner Eustaquio Franco Neto', treinos: 1 },
]

const ARENA_PIOR_CASO: OrgStats = {
  presencas: 12345,
  checkins: 12345,
  treinos: 12345,
  activeStudents: 12345,
  sessionsHeld: 12345,
  strongestMonth: { month: '2026-09', treinos: 1 },
  busiestWeekday: { weekday: 3, treinos: 1 },
  busiestHour: { hour: 19, presencas: 1 },
  topClass: { name: TURMA_LONGA, presencas: 1 },
  topStudents: ALUNOS_ASSIDUOS.map((a, i) => ({ studentId: `a${i}`, treinos: a.treinos })),
}

const RETRO_ARENA: OrgRetro = {
  stats: ARENA_PIOR_CASO,
  cards: buildOrgCards(ARENA_PIOR_CASO, { arenaName: ARENA_LONGA, windowLabel: JANELA }),
  topStudents: ALUNOS_ASSIDUOS,
  arena: { name: ARENA_LONGA, logoUrl: null },
  windowLabel: JANELA,
}

/**
 * A moldura que o `RetroDeck` dá ao cartão: raiz `relative mx-auto w-full max-w-md
 * overflow-hidden` com o cartão em `h-full`, as barras de progresso por cima e o
 * "Compartilhar" no rodapé. A altura é `100dvh`, como no deck de verdade: o viewport e a
 * moldura andam juntos, e é essa dupla (568, 701 e 720 px no spec) que decide se o cartão
 * cabe e qual degrau de tamanho ele usa. Uma moldura fixa em 568 px num viewport de 900
 * misturaria as regras de tela alta com uma moldura baixa, combinação que nenhum aparelho
 * produz.
 *
 * A lista de molduras desfaz o respiro do bloco (`-mx-4`, no pai e não em cada moldura:
 * margem negativa no filho faz o pai medir como estourado) para a moldura ter a largura da
 * tela, como o deck tem. As regras de "celular baixo" do cartão (`max-height: 720px`) olham
 * o viewport: quem mede a moldura ajusta o viewport à altura do aparelho (ver o spec).
 */
function MolduraDeck({ card }: { card: RetroCard }) {
  return (
    <div className="relative mx-auto h-[100dvh] w-full max-w-md overflow-hidden bg-surface text-white">
      <RetroCardView card={card} animate={false} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex gap-1 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-1 min-w-0 flex-1 rounded-full bg-white/25" />
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pb-safe">
        <div className="pointer-events-none flex justify-center pb-4 pt-2">
          <ShareCardButton kind={card.kind} scope="aluno" />
        </div>
      </div>
    </div>
  )
}

/** Um bloco medido. O `data-rig` é o que o Playwright itera. */
// Menu do admin no pior caso: o DONO vê o Mais mais cheio (10 atalhos na folha), e o nome da
// academia tem 60 letras para apertar o cabeçalho da folha (nome truncado contra o Sair).
const ADMIN_NAV = buildAdminNav({ isOwner: true, allowed: true })
const ALUNO_NAV = buildStudentNav({ isStudent: true, isStaff: false, isPlatformAdmin: false })
const ALUNO_NAV_VISITANTE = buildStudentNav({ isStudent: false, isStaff: false, isPlatformAdmin: false })
// Pior caso da folha: professor E admin da plataforma (6 atalhos).
const ALUNO_NAV_PIOR_CASO = buildStudentNav({ isStudent: true, isStaff: true, isPlatformAdmin: true })
const ARENA_60 = 'Associação Esportiva e Recreativa de Beach Tennis Praia do S'

/**
 * A "tela do celular" da bancada. A barra e a folha do admin são `fixed`; o `transform` faz
 * deste quadro o bloco de contenção delas, então `inset-x-0 bottom-0` resolve contra o quadro
 * e não contra a página. Sem ele a barra grudaria no pé da janela do teste e ficaria fora de
 * qualquer medição por bloco. Sem `mx` próprio: o pai desfaz o respiro do bloco (`-mx-4`) para o
 * quadro ter a largura da tela, como o aparelho tem. A altura do quadro deve ser a do viewport
 * do teste, porque a folha limita a própria altura em `100dvh`.
 */
function TelaDoCelular({ alturaPx, children }: { alturaPx: number; children: React.ReactNode }) {
  return (
    <div
      data-rig-tela
      className="relative overflow-hidden border-y border-surface-border bg-surface [transform:translateZ(0)]"
      style={{ height: alturaPx }}
    >
      {children}
    </div>
  )
}

function Bloco({ nome, children }: { nome: string; children: React.ReactNode }) {
  return (
    <section data-rig={nome} className="border-b border-surface-border p-4">
      {/* data-rig-label: o rótulo da bancada não é conteúdo do produto, e sem essa
          marca ele entrava nas asserções junto com os rótulos reais. */}
      <p
        data-rig-label
        className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500"
      >
        {nome}
      </p>
      {children}
    </section>
  )
}

// ── Duelos: pior caso (nome de 60 letras, ranking de 5 linhas, cidade e arena compridas) ──
const NOME_60 = 'Maria Fernanda Albuquerque Cavalcanti de Souza Menezes Pinhe'
const DUELO_AGORA = '2026-12-16T15:00:00.000Z'
const DUELO_EU = 'eu'
const CONFRONTOS_DUELOS = [
  { opponentId: 'a1', name: ARENA_60, wins: 12, losses: 7 },
  { opponentId: 'b1', name: 'Bia', wins: 1, losses: 3 },
  { opponentId: null, name: 'Jogador removido', wins: 2, losses: 0 },
]
const DUELO_CIDADE = 'São José dos Campos do Sul Fluminense'

function vaga(over: Partial<DuelSeatInfo> & Pick<DuelSeatInfo, 'id' | 'side'>): DuelSeatInfo {
  return {
    seat: 1,
    status: 'accepted',
    expiresAt: null,
    profileId: null,
    name: null,
    avatarUrl: null,
    invitedAt: null,
    hasLink: false,
    ...over,
  }
}

function duelo(over: Partial<DuelInfo> & Pick<DuelInfo, 'id' | 'status' | 'seats'>): DuelInfo {
  return {
    sport: 'beach_tennis',
    format: 'singles',
    ranked: true,
    scoringMode: 'tiebreak',
    scoringTarget: 10,
    whenWhere: 'Sábado às 18h, quadra coberta da arena do bairro, ao lado do bar',
    createdBy: DUELO_EU,
    expiresAt: '2026-12-18T15:00:00.000Z',
    createdAt: '2026-12-15T15:00:00.000Z',
    result: null,
    myPoints: null,
    ...over,
  }
}

const SEAT_EU = vaga({ id: 's-eu', side: 'A', profileId: DUELO_EU, name: 'Você' })
const SEAT_ADV = vaga({ id: 's-adv', side: 'B', profileId: 'adv', name: NOME_60 })

const DUELO_CONVITE = duelo({
  id: 'd1',
  status: 'pending_seats',
  createdBy: 'adv',
  seats: [
    vaga({ id: 's-c', side: 'A', profileId: 'adv', name: NOME_60 }),
    vaga({ id: 's-i', side: 'B', profileId: DUELO_EU, name: 'Você', status: 'invited', expiresAt: '2026-12-18T15:00:00.000Z' }),
  ],
})
const DUELO_PLACAR = duelo({
  id: 'd2',
  status: 'awaiting_confirmation',
  seats: [SEAT_EU, SEAT_ADV],
  result: { submittedBy: 'adv', scoreA: 8, scoreB: 10, status: 'pending', confirmBy: '2026-12-18T15:00:00.000Z' },
})
const DUELO_ABERTO = duelo({ id: 'd3', status: 'scheduled', seats: [SEAT_EU, SEAT_ADV] })

const DUELOS_PRECISA: PendingItem[] = [
  { kind: 'invite', duel: DUELO_CONVITE, seatId: 's-i', deadline: '2026-12-18T15:00:00.000Z', opponentName: NOME_60, asPartner: false },
  { kind: 'confirm', duel: DUELO_PLACAR, deadline: '2026-12-18T15:00:00.000Z', myScore: 10, theirScore: 8, opponentName: NOME_60 },
]

const DUELOS_RANKING: DuelPlayerCard[] = [DUELO_EU, 'a', 'b', 'c', 'd'].map((id, i) => ({
  id,
  name: i === 1 ? NOME_60 : `Jogador ${i + 1} ${NOME_LONGO}`,
  avatarUrl: null,
  city: DUELO_CIDADE,
  sports: ['beach_tennis'],
  arenas: [ARENA_60],
  rank: { position: i + 1, points: 1234 - i * 100 },
}))

const DUELO_CARTA: DuelPlayerCard = { ...DUELOS_RANKING[1], rank: { position: 2, points: 1134 } }

// Detalhe em três estados: placar a lançar, a confirmar (adversário lançou) e convite reenviável.
const DUELO_PARA_LANCAR = duelo({ id: 'd4', status: 'scheduled', seats: [SEAT_EU, SEAT_ADV] })
const DUELO_PARA_REENVIAR = duelo({
  id: 'd5',
  status: 'pending_seats',
  seats: [SEAT_EU, vaga({ id: 's-o', side: 'B', status: 'open', hasLink: true })],
})

// Dupla e mista: 4 vagas com nomes de 60 letras. (1) o criador olha: parceiro aceito, capitão
// adversário aceito e o parceiro dele com convite pendente; (2) o criador olha com a própria vaga de
// parceiro aberta (botões de convite) e a B2 fechada até a B1 aceitar; (3) o capitão adversário olha
// a B2 recusada, que reabre para ele.
const VENCE = '2026-12-18T15:00:00.000Z'
const DUPLA_PENDENTE = duelo({
  id: 'd6',
  format: 'mixed',
  status: 'pending_seats',
  seats: [
    vaga({ id: 'dA1', side: 'A', profileId: DUELO_EU, name: 'Você' }),
    vaga({ id: 'dA2', side: 'A', seat: 2, profileId: 'p1', name: NOME_60 }),
    vaga({ id: 'dB1', side: 'B', profileId: 'adv', name: NOME_60 }),
    vaga({ id: 'dB2', side: 'B', seat: 2, profileId: 'p2', name: NOME_60, status: 'invited', expiresAt: VENCE }),
  ],
})
const DUPLA_FECHADA = duelo({
  id: 'd7',
  format: 'doubles',
  status: 'pending_seats',
  seats: [
    vaga({ id: 'fA1', side: 'A', profileId: DUELO_EU, name: 'Você' }),
    vaga({ id: 'fA2', side: 'A', seat: 2, status: 'open' }),
    vaga({ id: 'fB1', side: 'B', profileId: 'adv', name: NOME_60, status: 'invited', expiresAt: VENCE }),
    vaga({ id: 'fB2', side: 'B', seat: 2, status: 'open' }),
  ],
})
const DUPLA_CAPITAO = duelo({
  id: 'd8',
  format: 'doubles',
  status: 'pending_seats',
  createdBy: 'adv',
  seats: [
    vaga({ id: 'cA1', side: 'A', profileId: 'adv', name: NOME_60 }),
    vaga({ id: 'cA2', side: 'A', seat: 2, profileId: 'p1', name: NOME_60 }),
    vaga({ id: 'cB1', side: 'B', profileId: DUELO_EU, name: 'Você' }),
    vaga({ id: 'cB2', side: 'B', seat: 2, profileId: 'p2', name: NOME_60, status: 'declined' }),
  ],
})
const DUPLA_PRECISA: PendingItem[] = [
  { kind: 'invite', duel: DUPLA_PENDENTE, seatId: 'dB2', deadline: VENCE, opponentName: NOME_60, asPartner: true },
]

export default function BancadaResponsiva() {
  if (process.env.NODE_ENV === 'production') notFound()

  return (
    <div className="min-h-screen bg-surface text-white">
      <div className="mx-auto max-w-2xl">
        {/* Menu lateral do admin (só md+). É o PRIMEIRO bloco para o teste medir o Sair sem rolar
            a página, e o irmão de 2400px dá ao `sticky top-0 h-screen` o que rolar: sem ele a
            bancada não distinguiria um menu fixo de um que sobe junto com a página. */}
        <Bloco nome="admin-menu-lateral">
          <div className="hidden md:flex">
            <AdminSidebar
              nav={ADMIN_NAV}
              orgName={ARENA_60}
              orgSlug="arena-sol"
              logoUrl={null}
              personName="Maria Fernanda Albuquerque Cavalcanti"
              roleLabel="Dono"
            />
            <div className="h-[2400px] min-w-0 flex-1 border-l border-surface-border bg-surface-card/30 p-4 text-xs text-slate-500">
              conteúdo da página (2400px) para o menu lateral ter o que rolar ao lado
            </div>
          </div>
        </Bloco>

        <Bloco nome="hero-header">
          <HeroHeader
            name="Icaro"
            stats={[
              { label: 'Créditos', value: 12 },
              { label: 'Aulas/semana', value: 3 },
              {
                label: 'Check-ins do mês · Wellhub',
                value: '5/12',
                progress: 5 / 12,
                hint: 'Faltam 7 para a meta',
              },
            ]}
          />
        </Bloco>

        <Bloco nome="class-card">
          <ClassCard class_={TURMA} enrolledCount={8} />
        </Bloco>

        <Bloco nome="checkin-progress">
          <CheckinProgressCard
            partner="totalpass"
            progress={{ target: 16, done: 12, remaining: 4, ahead: 0 }}
          />
        </Bloco>

        <Bloco nome="frequencia">
          <StudentFrequencyCard
            totals={{ studentId: 's1', present: 18, absent: 3, notified: 2, expected: 23, rate: 78 }}
            periodLabel="agosto de 2026"
          />
        </Bloco>

        <Bloco nome="liga-hero">
          <LigaHero
            division="diamante"
            points={1284}
            position={1}
            divisionSize={12}
            pointsToPromote={null}
            streakWeeks={7}
            sport="beach_tennis"
            endsOn="2026-08-31"
            promoteCount={3}
          />
        </Bloco>

        <Bloco nome="standings-table">
          <StandingsTable rows={STANDINGS} nameById={NOMES} highlightId="p1" />
        </Bloco>

        <Bloco nome="division-ranking">
          <DivisionRanking
            division="ouro"
            divisionSize={3}
            entries={[
              { studentId: 'p1', fullName: NOME_LONGO, avatarUrl: null, points: 240, position: 1, isMe: false },
              { studentId: 'p2', fullName: 'João Pedro Gonçalves', avatarUrl: null, points: 210, position: 2, isMe: true },
              { studentId: 'p3', fullName: 'Ana Beatriz Nascimento', avatarUrl: null, points: 180, position: 3, isMe: false },
            ]}
            promoteCount={1}
            demoteFrom={3}
          />
        </Bloco>

        {/* Mesma seção de confrontos do admin: cabeçalho com o botão de exportar
            e a grade de cards. */}
        <Bloco nome="confronto-dupla">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-white">Confrontos</h2>
            <ExportMatchesButton sheet={PLANILHA_CONFRONTOS} fileName="confrontos-bancada.xlsx" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CONFRONTOS.map((m) => (
              <MatchScoreCard key={m.id} match={m} isAdmin currentUserId="" />
            ))}
          </div>
        </Bloco>

        <Bloco nome="event-stats">
          <dl className="grid grid-cols-3 gap-2">
            <EventStat label="Torneios" value={4} />
            <EventStat label="Com inscrição" value={2} tone="emerald" />
            <EventStat label="Atletas" value={128} tone="brand" />
          </dl>
        </Bloco>

        {/* Mesma grade da tela Wellhub (a única com StatCard em moeda): a bancada
            precisa medir o layout REAL, senão o teste passa sobre um caso mais fácil
            do que o que existe em produção. */}
        <Bloco nome="stat-cards-moeda">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Perdido no mês" value="R$ 12.345,67" hint="no mês, incluindo perdoadas" />
            <StatCard label="Receita parceiro" value="R$ 1.234,56" hint="sem valor configurado" />
          </div>
        </Bloco>

        {/* O aviso de versão nova é fixo no rodapé e some da tela na maior parte do
            tempo, então é justamente o tipo de componente que ninguém revisa em
            320px. Aqui ele é renderizado em fluxo (o `fixed` não muda a largura
            medida) e passa pelas mesmas asserções. */}
        <Bloco nome="update-banner">
          <div className="relative h-24">
            <UpdateBanner />
          </div>
        </Bloco>

        {/* Agenda de quadras: planta ao vivo + grade arrastável. `onMove` é um fake dentro
            de AgendaBench; a grade rola dentro do próprio contêiner, a página não. */}
        <Bloco nome="agenda-quadras">
          <AgendaBench />
        </Bloco>

        {/* Aluguel de quadras (fase 2A): fluxo público, checkout, ficha de quem reservou, diálogo de
            balcão (aberto, em portal) e as peças do painel da dona. */}
        <Bloco nome="aluguel-reservar"><RentalBench bloco="reservar" /></Bloco>
        <Bloco nome="aluguel-checkout"><RentalBench bloco="checkout" /></Bloco>
        <Bloco nome="aluguel-status"><RentalBench bloco="status" /></Bloco>
        <Bloco nome="aluguel-painel"><RentalBench bloco="painel" /></Bloco>
        <Bloco nome="aluguel-balcao"><RentalBench bloco="balcao" /></Bloco>
        {/* Barra de baixo do admin (celular): quadro baixo, só a pílula. */}
        <Bloco nome="admin-barra">
          <div className="-mx-4">
            <TelaDoCelular alturaPx={260}>
              <AdminBottomNav nav={ADMIN_NAV} orgName={ARENA_60} orgSlug="arena-sol" roleLabel="Dono" />
            </TelaDoCelular>
          </div>
        </Bloco>

        {/* A folha "Mais" aberta, num quadro com a altura do iPhone SE (568px, a mesma que o
            teste põe no viewport): é o celular mais baixo, onde a grade precisa rolar. */}
        <Bloco nome="admin-mais">
          <div className="-mx-4">
            <TelaDoCelular alturaPx={568}>
              <AdminBottomNav
                nav={ADMIN_NAV}
                orgName={ARENA_60}
                orgSlug="arena-sol"
                roleLabel="Dono"
                initialOpen
              />
            </TelaDoCelular>
          </div>
        </Bloco>

        {/* Barra de baixo do aluno: 5 alvos (aluno) e 4 (visitante, sem Mais). */}
        <Bloco nome="aluno-barra">
          <div className="-mx-4">
            <TelaDoCelular alturaPx={260}>
              <StudentBottomNav nav={ALUNO_NAV} userName={NOME_LONGO} orgName={ARENA_60} />
            </TelaDoCelular>
          </div>
        </Bloco>

        <Bloco nome="aluno-barra-visitante">
          <div className="-mx-4">
            <TelaDoCelular alturaPx={260}>
              <StudentBottomNav nav={ALUNO_NAV_VISITANTE} userName={NOME_LONGO} orgName={ARENA_60} />
            </TelaDoCelular>
          </div>
        </Bloco>

        {/* Folha "Mais" do aluno aberta no pior caso, no quadro de 568px (iPhone SE). */}
        <Bloco nome="aluno-mais">
          <div className="-mx-4">
            <TelaDoCelular alturaPx={568}>
              <StudentBottomNav nav={ALUNO_NAV_PIOR_CASO} userName={NOME_LONGO} orgName={ARENA_60} initialOpen />
            </TelaDoCelular>
          </div>
        </Bloco>

        {/* Configurações em hub: a lista de seções e o aviso "Mudou de lugar", como no celular. */}
        <Bloco nome="config-lista">
          <div className="space-y-6">
            <SettingsNavList />
            <MovedNotice />
          </div>
        </Bloco>

        {/* Abas do torneio do aluno (Sobre · Classificação · Jogos): três rótulos em uma linha aos 320px. */}
        <Bloco nome="torneio-abas">
          <TournamentTabs active="classificacao" />
        </Bloco>

        {/* Painel "Agendar" da agenda do aluno, aberto, com todas as linhas. */}
        <Bloco nome="agendar-hub">
          <ScheduleHub groups={buildScheduleHub({ dayUseAvailable: true })} initialOpen />
        </Bloco>

        {/* Página Parceiros: abas Wellhub | TotalPass e a fila de check-ins sem aluno, no pior
            caso (nome de 40 letras, código TotalPass de 27 caracteres sem quebra natural). */}
        <Bloco nome="parceiros-abas">
          <div className="space-y-3">
            <PartnerTabs active="totalpass" hrefFor={() => '#'} />
            <UnmatchedCheckinList
              rows={[
                {
                  id: 'p1',
                  checkinDate: '2026-12-18',
                  memberId: 'EQ2B3FBKEQ2B3FBKEQ2B3FBKEQ2',
                  memberName: 'Maria Aparecida dos Santos de Albuquerque',
                  validated: true,
                },
                { id: 'p2', checkinDate: '2026-12-18', memberId: 'EQ2B3FBK', memberName: null, validated: false },
              ]}
              students={[{ id: 's1', full_name: 'Maria Aparecida dos Santos de Albuquerque Lima' }]}
            />
          </div>
        </Bloco>

        {/* Agenda com as três vistas (Semana, Mês, Passados) ao lado do título. */}
        <Bloco nome="agenda-abas">
          <AgendaView
            todayISO="2026-12-16"
            sessions={[]}
            weekEvents={[]}
            weekHolidays={{}}
            monthEvents={[]}
            currentMonth="2026-12"
            orgHolidays={[]}
            hub={[]}
            history={[]}
          />
        </Bloco>

        {/* "Passados" no pior caso: título de 60 letras, desfecho e modalidade longos, torneio sem hora. */}
        <Bloco nome="agenda-passados">
          <HistoryList
            items={[
              { id: 'a', kind: 'aula', date: '2026-12-10', start: '19:00:00', title: 'Beach tennis avançado de segunda e quarta com o professor Fulano de Tal', subtitle: 'Beach tennis', sport: 'beach_tennis', outcome: 'Presente', href: null },
              { id: 'b', kind: 'torneio', date: '2026-12-06', start: null, title: 'Super 8 de Verão da Arena Orbi Beach Club e Amigos', subtitle: 'Beach tennis', sport: 'beach_tennis', outcome: 'Vice-campeão', href: '/torneios/x' },
              { id: 'c', kind: 'dayuse', date: '2026-11-28', start: '08:00:00', title: 'Quadra 2 coberta', subtitle: '08:00 às 09:00', sport: null, outcome: 'Reservado', href: null },
            ]}
          />
        </Bloco>

        {/* Vitrine de medalhas: conquistadas (famílias com nível e soltas) e três objetivos com barra. */}
        <Bloco nome="liga-medalhas">
          <MedalsCard
            sport="beach_tennis"
            familyValues={{ aulas: 120, streak: 9, casa: 14, elogios_recebidos: 12, elogios_dados: 3 }}
            medals={['aulas_10', 'aulas_50', 'aulas_100', 'streak_4', 'streak_8', 'casa_6m', 'casa_12m', 'torneio_vitoria', 'madrugador'].map((k) => ({
              id: k, organization_id: 'o', student_id: 's', medal_key: k,
              sport: k.startsWith('casa') ? null : 'beach_tennis', earned_at: '2026-12-01', seen_at: null,
            }))}
          />
        </Bloco>

        {/* Perfil em lista no pior caso: todas as seções, um rótulo de 40 letras e valores longos à direita. */}
        <Bloco nome="perfil-lista">
          <ProfileList
            groups={buildProfileGroups({ hasMembership: true, isDependent: false, hasPartner: false }).map((g, gi) => ({
              ...g,
              items: g.items.map((it, ii) =>
                gi === 0 && ii === 0 ? { ...it, label: 'Dados pessoais e de contato do aluno' } : it,
              ),
            }))}
            values={{ plano: '128 créditos', frequencia: '23 este mês' } as Partial<Record<ProfileSlug, string>>}
          />
        </Bloco>

        {/* Cartões do deck do aluno no pior caso, um por moldura de 100dvh (a altura do viewport). */}
        <Bloco nome="retro-card">
          <div className="-mx-4 space-y-4">
            {CARTOES_DECK.map((card) => (
              <MolduraDeck key={card.kind} card={card} />
            ))}
          </div>
        </Bloco>

        {/* A tela do dono: a grade de produção e, abaixo, o mesmo componente numa coluna de
            224 px, que é a largura de cada cartão no admin a 768 px (duas colunas ao lado da
            barra lateral) e a mais estreita que a grade produz. Sem os alunos assíduos na
            segunda, que só repetiriam a lista (e o id dela). */}
        <Bloco nome="retro-org">
          <OrgRetroView data={RETRO_ARENA} />
          <p
            data-rig-label
            className="mb-2 mt-6 text-[10px] font-bold uppercase tracking-wider text-slate-500"
          >
            cartões a 224px
          </p>
          <div className="w-[224px] max-w-full">
            <OrgRetroView data={{ ...RETRO_ARENA, topStudents: [] }} />
          </div>
        </Bloco>

        {/* Padrão A na forma mais crua: rótulo longo contra chip que não pode
            encolher. Reproduz a linha do SubscriptionCard sem precisar de sessão. */}
        <Bloco nome="linha-rotulo-chip">
          <Card>
            <div className="flex flex-col gap-2 xs:flex-row xs:items-start xs:justify-between xs:gap-3">
              <div className="min-w-0">
                <h3 className="break-words font-semibold text-white">
                  Plano Mensal Ilimitado — Beach Tennis
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">Aulas livres em qualquer horário</p>
              </div>
              <span className="shrink-0">
                <Badge variant="warning">Aguardando pagamento</Badge>
              </span>
            </div>
          </Card>
        </Bloco>

        {/* Duelos: home (resumo, pendências, ranking de 5 linhas), entrada/novo e detalhe. */}
        <Bloco nome="duelos-home">
          <DuelosHome
            viewerId={DUELO_EU}
            nowIso={DUELO_AGORA}
            season={{ position: 2, total: 1234, points: 1134, wins: 12, losses: 3, pointsToNext: 100 }}
            seasonBounds={{ startsOn: '2026-10-01', endsOn: '2026-12-31' }}
            needsYou={DUELOS_PRECISA}
            others={[DUELO_ABERTO]}
            ranking={DUELOS_RANKING}
            confrontos={CONFRONTOS_DUELOS}
            filters={{
              sport: 'beach_tennis',
              scopeKey: 'br',
              city: DUELO_CIDADE,
              arenas: [{ id: 'a1', name: ARENA_60 }],
            }}
          />
        </Bloco>

        {/* Confronto direto: card da home, lista (nome de 60 letras) e detalhe com jogos. */}
        <Bloco nome="duelos-confrontos">
          <div className="space-y-6">
            <MyConfrontosCard opponents={CONFRONTOS_DUELOS} />
            <HeadToHeadList opponents={CONFRONTOS_DUELOS} />
            <HeadToHeadDetail
              h2h={{
                opponent: { id: 'a1', name: ARENA_60, avatarUrl: null },
                wins: 12,
                losses: 7,
                games: [
                  { duelId: 'g1', won: true, mine: 6, theirs: 4, ranked: true, sport: 'futevolei', format: 'singles', playedAt: '2026-12-10T10:00:00Z' },
                  { duelId: 'g2', won: false, mine: 3, theirs: 6, ranked: false, sport: 'beach_tennis', format: 'singles', playedAt: '2026-12-03T10:00:00Z' },
                ],
              }}
            />
          </div>
        </Bloco>

        <Bloco nome="duelos-novo">
          <div className="space-y-6">
            <EnterDuelosForm state="left" initialSports={['beach_tennis', 'padel', 'futevolei']} />
            <NewDuelForm sports={['beach_tennis', 'padel', 'tenis', 'futevolei', 'volei_praia']} />
            <DuelPlayerCardView player={DUELO_CARTA} />
            <SeatLinkPanel
              url="https://arenahub.website/duelo/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
              whatsappUrl="https://wa.me/?text=oi"
            />
          </div>
        </Bloco>

        <Bloco nome="duelos-detalhe">
          <div className="space-y-6">
            <DuelDetail duel={DUELO_PARA_LANCAR} viewerId={DUELO_EU} nowIso={DUELO_AGORA} />
            <DuelDetail duel={DUELO_PLACAR} viewerId={DUELO_EU} nowIso={DUELO_AGORA} />
            <DuelDetail duel={DUELO_PARA_REENVIAR} viewerId={DUELO_EU} nowIso={DUELO_AGORA} />
          </div>
        </Bloco>

        {/* Duelos em dupla e mista: novo duelo com "Quem joga", detalhe de 4 vagas e ranking por formato. */}
        <Bloco nome="duelos-dupla">
          <div className="space-y-6">
            <NewDuelForm sports={['beach_tennis', 'padel']} initialFormat="doubles" />
            <NewDuelForm sports={['beach_tennis', 'padel']} initialFormat="mixed" myGender={null} />
            <DuelDetail duel={DUPLA_PENDENTE} viewerId={DUELO_EU} nowIso={DUELO_AGORA} />
            <DuelDetail duel={DUPLA_FECHADA} viewerId={DUELO_EU} nowIso={DUELO_AGORA} />
            <DuelDetail duel={DUPLA_CAPITAO} viewerId={DUELO_EU} nowIso={DUELO_AGORA} />
            <DuelosHome
              viewerId={DUELO_EU}
              nowIso={DUELO_AGORA}
              season={{ position: 2, total: 1234, points: 1134, wins: 12, losses: 3, pointsToNext: 100 }}
              seasonBounds={{ startsOn: '2026-10-01', endsOn: '2026-12-31' }}
              needsYou={DUPLA_PRECISA}
              others={[DUPLA_FECHADA]}
              ranking={DUELOS_RANKING}
              filters={{
                sport: 'beach_tennis',
                format: 'mixed',
                scopeKey: 'br',
                city: DUELO_CIDADE,
                arenas: [{ id: 'a1', name: ARENA_60 }],
              }}
            />
          </div>
        </Bloco>
      </div>
    </div>
  )
}
