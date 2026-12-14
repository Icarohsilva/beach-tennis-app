// types/index.ts
//
// DayUsePaymentMethod é importado de lib/dayuse/paymentMethod.ts em vez de
// declarado aqui: o tipo e as janelas de hold que dependem dele andam juntos, e
// separá-los faria a janela ser decidida longe de quem define os métodos.
import type { DayUsePaymentMethod, DayUsePaymentTiming } from '@/lib/dayuse/paymentMethod'

// 'athlete' = tem relação com a academia (jogou torneio, usou day use) sem ser
// aluno dela. As telas do admin filtram 'student', então o atleta não aparece
// na lista de alunos. Ver 20260810000100_athlete_role.sql.
export type UserRole = 'student' | 'athlete' | 'admin' | 'super_admin'
export type OrganizationStatus = 'active' | 'suspended'
export type StudentLevel = 'A' | 'B' | 'C' | 'D' | 'iniciante'
export type PaymentType = 'subscriber' | 'per_class' | 'wellhub' | 'totalpass'
export type ClassType = 'kids' | 'adult'
/**
 * Aluno adulto ou kids NESTA academia (`memberships.age_group`).
 *
 * Mesmos valores de ClassType, tipo separado de propósito: um descreve a turma e o
 * outro a pessoa. Comparar os dois é justamente o que gera o aviso de turma
 * incompatível — e um alias esconderia que são duas decisões diferentes.
 */
export type AgeGroup = 'kids' | 'adult'
/**
 * Como o aluno quer pagar uma aula quando as duas formas estão disponíveis.
 *
 * `undefined` = não escolheu, e a precedência de sempre decide (plano antes de
 * crédito). `'credit'` é escolha explícita e fura os limites do plano — cota do
 * ciclo e teto diário —, porque crédito é aula comprada à parte. Ver
 * `preferCredit` em lib/utils/accessRules.ts.
 */
export type PayWith = 'plan' | 'credit'
export type BookingStatus = 'confirmed' | 'cancelled'
export type BookingType = 'extra' | 'makeup'
export type AttendanceStatus = 'present' | 'absent' | 'late'
// 'self' = o próprio aluno confirmou pelo app (ver SelfCheckin).
export type AttendanceSource = 'manual' | 'wellhub' | 'totalpass' | 'self'
export type CheckinPartner = 'wellhub' | 'totalpass'

/**
 * Motivo da adição de um aluno sem plano, parceiro nem crédito a uma sessão.
 * Pré-declaração: 'experimental' e 'on_spot' gravam payments na hora, o que
 * SUPRIME a dívida automática da presença (via payments_session_student_unique).
 * 'open' não grava nada — a presença cria a pendência normalmente.
 */
export type AddStudentReason = 'experimental' | 'on_spot' | 'open'

export interface OrgIntegration {
  id: string
  organization_id: string
  partner: CheckinPartner
  gym_id: string
  webhook_secret: string
  // Chave do Access Control API (Bearer) usada no validate. Segredo — nunca vai ao browser.
  api_key: string | null
  environment: 'sandbox' | 'production'
  status: 'connected' | 'disconnected'
  connected_at: string
  created_at: string
}

// Versão segura para o browser: NUNCA inclui os segredos (webhook_secret, api_key).
// Use este tipo em qualquer dado de integração serializado para Client Components.
export type OrgIntegrationView = Omit<OrgIntegration, 'webhook_secret' | 'api_key'> & {
  has_api_key: boolean
}

export interface PendingCheckin {
  id: string
  organization_id: string
  partner: CheckinPartner
  partner_member_id: string
  checkin_date: string
  external_ref: string | null
  payload: unknown
  resolved: boolean
  partner_validated: boolean
  partner_validation_error: string | null
  created_at: string
}

export interface PartnerCheckinRate {
  organization_id: string
  partner: CheckinPartner
  value: number
  updated_at: string
}

export type SessionStatus = 'scheduled' | 'completed' | 'cancelled'
export type SubscriptionStatus = 'active' | 'paused' | 'cancelled' | 'pending_payment' | 'past_due'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded'
export type PaymentTransactionType = 'subscription' | 'per_class' | 'trial' | 'day_use'
export type CreditTransactionType = 'renewed' | 'used' | 'refunded' | 'expired' | 'purchased'
export type Periodicity = 'monthly' | 'bimonthly' | 'quarterly' | 'semiannual' | 'annual'
export type SubscriptionGateway = 'manual' | 'mercadopago'
export type Gender = 'M' | 'F'
export type TournamentCategory = 'masculino' | 'feminino' | 'misto' | 'livre'
/** Formações de dupla possíveis. Ordem canônica: MM < MF < FF. */
export type PairGenders = 'MM' | 'MF' | 'FF'
export type ParticipantType = 'individual' | 'dupla_fixa' | 'dupla_revezando'
// 'super8' mantido p/ leitura de linhas legadas; o motor novo usa 'americano'.
export type TournamentFormat =
  | 'americano'
  | 'round_robin'
  | 'eliminatoria'
  | 'grupos'
  | 'ranking'
  | 'super8'

/**
 * Como a partida é contada. Definido em lib/torneios/matchScore.ts, que é onde
 * a regra vive; aqui só o tipo, para o schema.
 */
export type ScoringMode = 'set' | 'fixed_games' | 'tiebreak'

/** Grade de camisa. A regra e os rótulos ficam em lib/torneios/shirt.ts. */
export type ShirtSize =
  | 'p' | 'm' | 'g' | 'gg' | 'xg'
  | 'baby_p' | 'baby_m' | 'baby_g' | 'baby_gg'

export interface ScoringConfig {
  sets_to_win: number
  /**
   * Em `scoring_mode: 'set'` é o ALVO do set (ganha quem chega a 6). Em
   * `'fixed_games'` é o TOTAL de games da partida, todos jogados. Ler este
   * número sem olhar o modo dá o placar errado — use `lib/torneios/matchScore.ts`.
   */
  games_per_set: number
  tiebreak_games: boolean
  /** Ausente em torneio anterior à coluna = 'set', o comportamento de sempre. */
  scoring_mode?: ScoringMode
}

export interface StandingRow {
  playerId: string
  played: number
  wins: number
  gamesFor: number
  gamesAgainst: number
  diff: number
  points: number
}
export type TournamentModality = 'dupla_fixa' | 'dupla_revezando'
export type TournamentStatus = 'draft' | 'open' | 'in_progress' | 'finished'
export type TrialStatus = 'pending' | 'attended' | 'no_show' | 'cancelled'

export interface Organization {
  id: string
  name: string
  slug: string
  invite_code: string
  logo_url: string | null
  brand_color: string | null
  description: string | null
  status: OrganizationStatus
  is_default: boolean
  owner_id: string | null
  owner_document: string | null
  is_listed: boolean
  state: string | null
  city: string | null
  neighborhood: string | null
  address_line: string | null
  sports: string[]
  whatsapp: string | null
  /** Handle do Instagram, sem "@" e sem URL — a página monta o link. */
  instagram: string | null
  cep: string | null
  address_number: string | null
  no_number: boolean
  tournament_discount_2_pct: number
  tournament_discount_3_pct: number
  onboarding_completed: boolean
  // Ponto da quadra, usado para conferir a confirmação de presença do aluno.
  // null = academia ainda não marcou o ponto (toda confirmação vira pendente).
  latitude: number | null
  longitude: number | null
  checkin_radius_m: number
  self_checkin_enabled: boolean
  created_at: string
}

// profiles = identidade compartilhada (1 por pessoa). Tudo que é por-academia mora
// em Membership. NÃO adicione campos por-academia aqui.
export interface Profile {
  id: string
  full_name: string
  avatar_url: string | null
  phone: string | null
  gender: Gender | null
  city: string | null
  is_platform_admin: boolean
  tour_aluno_seen_at: string | null
  tour_admin_seen_at: string | null
  created_at: string
  /** Exclusão permanente (global) — ver lib/aulas/studentIdentity.ts. null = identidade ativa. */
  deleted_at: string | null
}

// Vínculo de uma pessoa com uma academia. Fonte da verdade dos dados por-academia
// (a partir do Plano 2 substitui os campos correspondentes de Profile).
export interface Membership {
  id: string
  user_id: string
  organization_id: string
  role: UserRole
  is_co_owner: boolean // admin com poderes de dono (financeiro/configurações/equipe) sem ser o owner_id da org
  level: StudentLevel
  payment_type: PaymentType // eixo cobrança: 'subscriber' | 'per_class' (não recebe mais wellhub/totalpass)
  partner: CheckinPartner | null // eixo parceiro, independente da cobrança
  is_dependent: boolean
  parent_id: string | null
  age_group: AgeGroup // adulto ou kids nesta academia; espelha classes.type
  contract_active: boolean
  credits_balance: number // cache; verdade = credit_transactions
  monthly_checkin_target: number
  pending_partner: CheckinPartner | null
  wellhub_id: string | null
  totalpass_id: string | null
  sports: string[] // esportes que a pessoa pratica NESTA academia; slugs de lib/arenas/sports.ts
  liga_opted_out: boolean // aluno escolheu não aparecer no ranking da Liga; continua pontuando
  calendar_sync_enabled: boolean // aluno assina a agenda externa (.ics); ver lib/aulas/icsFeed.ts
  calendar_feed_token: string | null // segredo do link de assinatura; nulo até ativar pela 1a vez
  // Exclusão lógica por academia: null = ativo. Não confundir com contract_active,
  // que é "assinatura ativa". Toda listagem de aluno filtra `archived_at is null`.
  archived_at: string | null
  created_at: string
}

export interface Class {
  id: string
  organization_id: string
  name: string
  description: string | null
  level: StudentLevel
  sport: string | null // modalidade da turma; informativa, nunca bloqueia reserva
  type: ClassType
  // Restrição de sexo: null = livre (qualquer aluno). Turma Kids ignora este campo —
  // quem entra é sempre o dependente. Ver lib/aulas/classGenderRule.ts.
  gender_restriction: Gender | null
  day_of_week: number // 0=Sunday, 6=Saturday
  start_time: string // HH:MM
  end_time: string
  max_students: number
  is_active: boolean
  court: number
  /** Repasse de professor (opcional). Null em qualquer um = turma sem repasse configurado. */
  teacher_id: string | null
  teacher_class_value_cents: number | null
  teacher_split_percent: number | null
}

export interface ClassSession {
  id: string
  organization_id: string
  class_id: string
  session_date: string // YYYY-MM-DD
  status: SessionStatus
  notes: string | null
  /**
   * Overrides DESTA data sobre a turma. Nulo = herda `classes`.
   *
   * Existem para editar uma aula já gerada (remarcar a terça, trocar a quadra,
   * reduzir a lotação num dia de chuva) sem mudar a turma recorrente e, com ela,
   * todas as semanas seguintes. Nunca leia `classes.start_time` para uma sessão:
   * o resolvedor é `resolveSession` (lib/aulas/sessionOverride.ts).
   */
  start_time: string | null
  end_time: string | null
  court: number | null
  max_students: number | null
  /** Motivo do cancelamento desta data, mostrado ao aluno. */
  cancelled_reason: string | null
}

export interface Enrollment {
  id: string
  organization_id: string
  student_id: string
  class_id: string
  enrolled_at: string
  cancelled_at: string | null
  is_active: boolean
}

export interface SessionBooking {
  id: string
  organization_id: string
  student_id: string
  session_id: string
  type: BookingType
  status: BookingStatus
  from_enrollment: boolean
  credit_used: boolean
  booked_at: string
  cancelled_at: string | null
}

export interface Attendance {
  id: string
  organization_id: string
  student_id: string
  session_id: string
  status: AttendanceStatus
  source: AttendanceSource
  checked_in_at: string
}

export interface Checkin {
  id: string
  organization_id: string
  student_id: string
  partner: CheckinPartner
  checkin_date: string // YYYY-MM-DD
  session_id: string | null
  external_ref: string | null
  validation: 'manual' | CheckinPartner
  // Resultado do validate do parceiro (Wellhub). Só validados geram receita.
  partner_validated: boolean
  partner_validation_error: string | null
  created_by: string | null
  created_at: string
}

export type SelfCheckinStatus = 'validated' | 'pending' | 'rejected'

/** Por que a conferência de localização não pôde validar a confirmação. */
export type SelfCheckinGeoError =
  | 'denied' // aluno negou a permissão
  | 'unavailable' // o dispositivo não conseguiu obter posição
  | 'timeout' // demorou demais
  | 'unsupported' // browser sem geolocation
  | 'org_unset' // a academia não marcou o ponto da quadra
  | 'inaccurate' // leitura imprecisa demais para afirmar qualquer coisa
  | 'out_of_range' // fora do raio da academia

/**
 * Confirmação de presença feita pelo PRÓPRIO aluno pelo app, na janela em torno
 * da aula. Evidência, não veredito: quando `validated`, gera uma linha em
 * `attendance` com source='self'; quando `pending`, só vira presença depois de
 * o professor aprovar na chamada.
 *
 * Não confundir com `Checkin` (catraca do parceiro) nem com `Attendance`
 * (a marcação em si).
 */
export interface SelfCheckin {
  id: string
  organization_id: string
  student_id: string
  session_id: string
  status: SelfCheckinStatus
  latitude: number | null
  longitude: number | null
  accuracy_m: number | null
  /** Distância medida até a academia, em metros. null quando não houve GPS. */
  distance_m: number | null
  geo_error: SelfCheckinGeoError | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
}

export type MissedCheckinStatus = 'open' | 'paid' | 'waived'

/**
 * Check-in que a academia deixou de receber: o aluno de parceiro tinha aula
 * reservada e o professor marcou AUSENTE na chamada.
 *
 * Não confundir com `PendingCheckin` (fila do webhook sem aluno casado) nem com a
 * pendência financeira de aula avulsa (`Payment` com `session_id`).
 */
export interface MissedCheckin {
  id: string
  organization_id: string
  student_id: string
  session_id: string
  partner: CheckinPartner
  session_date: string // YYYY-MM-DD
  amount: number // reais, congelado no momento da falta
  status: MissedCheckinStatus
  payment_id: string | null // null quando amount = 0 (só controle, sem cobrança)
  resolved_at: string | null
  resolved_by: string | null
  resolution_note: string | null
  created_by: string | null
  created_at: string
}

export interface CreditTransaction {
  id: string
  organization_id: string
  student_id: string
  type: CreditTransactionType
  amount: number
  reason: string
  session_id: string | null
  subscription_id: string | null
  expires_at: string | null // null = expires at month end; date = makeup credit (30 days)
  created_at: string
}

export interface TrialBooking {
  id: string
  organization_id: string
  name: string
  email: string
  phone: string
  session_id: string
  status: TrialStatus
  must_pay_next: boolean
  created_at: string
}

export type PlanCycle = 'weekly' | 'monthly'

export interface SubscriptionPlan {
  id: string
  organization_id: string
  name: string
  description: string | null
  classes_per_week: number
  cycle: PlanCycle
  max_classes_per_day: number
  refund_on_late_cancel: boolean
  /**
   * Aula do plano não usada no ciclo vira saldo para o ciclo seguinte.
   *
   * Por plano, não por academia: a arena pode vender um plano em que a sobra
   * acumula e outro em que ela zera todo mês. Não afeta crédito avulso — o
   * saldo acumulado vive em plan_cycle_balances, escrito pelo cron
   * plan-cycle-close.
   */
  rollover_unused: boolean
  is_active: boolean
}

export interface PlanBillingOption {
  id: string
  organization_id: string
  plan_id: string
  periodicity: Periodicity
  price: number
  is_enabled: boolean
}

export interface GatewayIntegrationRequest {
  id: string
  organization_id: string
  requested_by: string
  gateway_name: string
  notes: string | null
  status: 'pending' | 'reviewed'
  created_at: string
}

export interface PlanRecommendation {
  id: string
  organization_id: string
  student_id: string
  plan_id: string
  billing_option_id: string
  created_by: string
  status: 'pending' | 'completed' | 'dismissed'
  created_at: string
}

export interface StudentSubscription {
  id: string
  organization_id: string
  student_id: string
  payer_id: string
  plan_id: string
  status: SubscriptionStatus
  starts_at: string
  ends_at: string | null
  next_billing_at: string
  discount_pct: number
  gateway_subscription_id: string | null
  billing_option_id: string | null
  periodicity: Periodicity | null
  price: number | null
  current_period_end: string | null
  gateway: SubscriptionGateway
}

export interface Payment {
  id: string
  organization_id: string
  student_id: string
  subscription_id: string | null
  session_id: string | null
  amount: number
  currency: string
  status: PaymentStatus
  type: PaymentTransactionType
  gateway_payment_id: string | null
  gateway: string
  dayuse_booking_id: string | null
  credits_qty: number | null
  // true = nasceu de uma pendência de check-in de parceiro, não de aula avulsa.
  // Quem filtra por dívida de avulsa precisa excluir estes (ver MissedCheckin).
  missed_checkin: boolean
  paid_at: string | null
  created_at: string
}

export interface Tournament {
  id: string
  organization_id: string
  name: string
  date: string
  sport: string
  category: TournamentCategory
  /** Formações de dupla aceitas — quem valida de verdade (ver migração 20260826000100). */
  allowed_pair_genders: PairGenders[]
  participant_type: ParticipantType
  format: TournamentFormat
  modality: TournamentModality | null
  level: StudentLevel
  sets_to_win: number
  games_per_set: number
  tiebreak_games: boolean
  scoring_mode: ScoringMode
  /**
   * A inscrição pede tamanho de camisa? Ligada, o campo é obrigatório e a
   * planilha de encomenda aparece no admin. Ver lib/torneios/shirt.ts.
   */
  shirt_sizes_enabled: boolean
  /** Junto com a de cima, a inscrição também pede o nome que vai estampado. */
  shirt_names_enabled: boolean
  /**
   * Super: o sorteio das rodadas nunca forma dupla de dois homens (só MF e FF).
   * Ver lib/torneios/schedule/americanoMixed.ts.
   */
  draw_no_male_pairs?: boolean
  /**
   * Super: todo jogo do mesmo tipo (MM x MM, FF x FF, misto x misto). Exclusiva
   * com `draw_no_male_pairs`.
   */
  draw_same_type?: boolean
  /** Convite do grupo do WhatsApp (chat.whatsapp.com/...). Só para inscritos. */
  whatsapp_group_url?: string | null
  status: TournamentStatus
  created_by: string
  cover_image_url: string | null
  winner1_id: string | null
  winner2_id: string | null
  winner3_id: string | null
  winner1_partner_id: string | null
  winner2_partner_id: string | null
  winner3_partner_id: string | null
  entry_price_cents: number | null
  pix_key: string | null
  max_players: number | null
  // Só no formato 'grupos'. group_count nulo = a academia não configurou e vale
  // o padrão de lib/torneios/formats.ts.
  group_count: number | null
  advance_per_group: number
  /** Evento que agrupa este torneio na divulgação. Nulo = torneio avulso. */
  event_id: string | null
  /** Vazio/nulo herda do evento — ver lib/torneios/content.ts. */
  description: string | null
  rules: string | null
  venue: string | null
  /** 'HH:MM:SS'. Não herda do evento — varia por categoria (misto 8h, masculino 14h). */
  start_time: string | null
  /** 'HH:MM:SS'. Fim previsto; com `court_numbers` vira ocupação dos espaços. */
  end_time: string | null
  /** Números dos espaços que o torneio ocupa (`spaces.number`). Vazio = nenhum. */
  court_numbers: number[]
  /** ISO. Nulo = só fecha por troca de status (comportamento de hoje). */
  registration_deadline: string | null
}

export type SpaceKind = 'court' | 'other'

/** Chave = day_of_week (0 = domingo). Ausente ou null = fechado nesse dia. */
export type OpeningHours = Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', [string, string] | null>>

export interface Space {
  id: string
  organization_id: string
  number: number
  kind: SpaceKind
  name: string
  sports: string[]
  covered: boolean
  lighting: boolean
  capacity_people: number | null
  opening_hours: OpeningHours
  photo_url: string | null
  photo_360_url: string | null
  sort_order: number
  is_active: boolean
  created_at: string
  rental_enabled: boolean
  rental_durations: number[]
  rental_step_minutes: 30 | 60
  rental_payment_timing: 'on_booking' | 'on_site'
}

/** Faixa de preço do aluguel (`space_prices`). `end_time` pode ser '24:00:00'. */
export interface SpacePriceRow {
  id: string
  organization_id: string
  space_id: string
  day_of_week: number
  start_time: string
  end_time: string
  price_per_hour_cents: number
}

export interface RentalCoupon {
  id: string
  organization_id: string
  code: string
  kind: 'percent' | 'fixed'
  value: number
  valid_from: string | null
  valid_until: string | null
  max_uses: number | null
  uses: number
  is_active: boolean
  created_at: string
}

export type RentalStatus = 'holding' | 'confirmed' | 'cancelled' | 'expired'
export type RentalPaymentMethod = 'free' | 'wallet' | 'mercadopago' | 'pix_manual' | 'on_site'
export type RentalPaymentStatus = 'pending' | 'paid' | 'not_required'

/**
 * Aluguel avulso de um horário de espaço (`rentals`). A ocupação na agenda é gravada pelo
 * trigger da tabela; a reserva passa por `book_rental_atomic`. Valores em centavos.
 * `end_time` pode ser '24:00:00'. `paid_by`/`cancelled_by`/`created_by` não têm FK de
 * propósito (só `booker_id` aponta para `profiles`).
 */
export interface Rental {
  id: string
  organization_id: string
  space_id: string
  date: string
  start_time: string
  end_time: string
  status: RentalStatus
  origin: 'online' | 'counter'
  booker_id: string | null
  customer_name: string
  customer_phone: string | null
  base_cents: number
  discount_cents: number
  discount_source: 'student' | 'coupon' | 'admin' | null
  discount_reason: string | null
  coupon_id: string | null
  total_cents: number
  wallet_cents: number
  payment_method: RentalPaymentMethod
  payment_status: RentalPaymentStatus
  paid_at: string | null
  paid_method: 'dinheiro' | 'pix' | 'maquininha' | 'online' | 'carteira' | null
  paid_by: string | null
  hold_until: string | null
  receipt_url: string | null
  receipt_uploaded_at: string | null
  refund_pix_key: string | null
  refund_pix_owner: string | null
  cancelled_at: string | null
  cancelled_by: string | null
  cancel_cause: 'arena_cancelou' | 'aluno_cancelou' | null
  cancel_reason: string | null
  created_by: string | null
  created_at: string
}

export type OccupancySource = 'class_session' | 'dayuse_slot' | 'tournament' | 'rental' | 'event' | 'block'

export interface TournamentPrize {
  id: string
  organization_id: string
  tournament_id: string
  kind: 'podium' | 'special'
  position: number | null
  description: string
  value_cents: number | null
  delivered_at: string | null
  created_at: string
}

/**
 * Evento: a capa que agrupa vários torneios do mesmo dia ou fim de semana.
 *
 * A academia divulga "Copa de Agosto", não "Super 8 Masculino B". O evento é só
 * agrupamento e capa — inscrição, chave, placar e pódio continuam no torneio.
 */
export interface TournamentEvent {
  id: string
  organization_id: string
  name: string
  /** Global (como o da academia): o link divulgado é /e/<slug>. */
  slug: string
  description: string | null
  /** Regulamento e local herdados pelos torneios do evento (lib/torneios/content.ts). */
  rules: string | null
  venue: string | null
  cover_image_url: string | null
  starts_on: string
  /** Nulo = evento de um dia só. */
  ends_on: string | null
  is_published: boolean
  created_by: string | null
  created_at: string
}

export interface TournamentEntry {
  id: string
  organization_id: string
  tournament_id: string
  player_id: string
  partner_id: string | null
  seed: number | null
  created_at: string
  payment_status: 'free' | 'pending' | 'paid'
  discount_pct: number
  final_price_cents: number
  receipt_url: string | null
  entry_status: 'confirmed' | 'waitlist' | 'offered'
  offer_expires_at: string | null
  /** Cobrança do parceiro (dupla fixa). Nulo = sem parceiro, ou linha anterior à cobrança em dupla. */
  partner_payment_status: 'free' | 'pending' | 'paid' | null
  partner_discount_pct: number
  partner_final_price_cents: number
  partner_receipt_url: string | null
  /** Tamanho de camisa (lib/torneios/shirt.ts). Nulo = torneio sem camisa. */
  shirt_size: ShirtSize | null
  partner_shirt_size: ShirtSize | null
  /** Nome estampado. Separado do `full_name`: a estampa é o apelido. */
  shirt_name: string | null
  partner_shirt_name: string | null
}

export interface Post {
  id: string
  organization_id: string
  author_id: string
  content: string
  image_urls: string[]
  likes_count: number
  is_pinned: boolean // mural de comunicados: fixado no topo do feed pela academia
  session_id: string | null
  tournament_id: string | null
  created_at: string
}

export interface Notification {
  id: string
  organization_id: string
  user_id: string
  type: string
  title: string
  body: string
  read: boolean
  created_at: string
}

/**
 * Os dois modelos de day use que as arenas usam de fato.
 * - `scheduled`: horário marcado, a vaga é do aluno (o que sempre existiu)
 * - `open`: livre no período, com rotação de quadra; `capacity` vira teto de
 *   pessoas no espaço, não de vagas num jogo
 */
export type DayUseKind = 'scheduled' | 'open'

export interface DayUseSlot {
  id: string
  organization_id: string
  court: number       // 1 ou 2
  date: string        // YYYY-MM-DD
  start_time: string  // HH:MM
  end_time: string
  capacity: number
  /** Modalidade (slug de lib/arenas/sports.ts). Rótulo, não restrição. */
  sport: string | null
  kind: DayUseKind
  /** Preço deste slot em centavos. null = usa o padrão da academia. */
  price_cents: number | null
  /** Capa pública (bucket dayuse-images), usada no preview do link. */
  cover_image_url: string | null
  /** Quando se paga: na inscrição ou na arena. Escolha do admin. */
  payment_timing: DayUsePaymentTiming
  notes: string | null
  is_active: boolean
  /** Recorrência que gerou este slot. null = criado à mão pelo admin. */
  recurrence_id: string | null
  /** Página de day use em que esta data aparece (dayuse_pages). */
  page_id?: string | null
  created_by: string
  created_at: string
}

/**
 * Página de day use: a capa que agrupa as datas de um mesmo day use ("Day Use
 * de Verão"), no mesmo desenho de `TournamentEvent`. Link público /dayuse/<slug>.
 */
export interface DayUsePage {
  id: string
  organization_id: string
  name: string
  slug: string
  description: string | null
  cover_image_url: string | null
  is_published: boolean
  created_by: string | null
  created_at: string
}

/**
 * Molde de day use fixo semanal — "todo domingo, 9h às 12h, quadra 1".
 *
 * Mesmo formato de `Class` (day_of_week + horário + court) de propósito: é o
 * que faz o day use recorrente ser gerado pela mesma passada do cron da grade.
 * A linha aqui não é reservável; o que o aluno vê é o `DayUseSlot` que ela gera.
 */
export interface DayUseRecurrence {
  id: string
  organization_id: string
  /** 0=domingo..6=sábado, igual a Class.day_of_week (getDay do JS). */
  day_of_week: number
  start_time: string
  end_time: string
  court: number
  sport: string | null
  kind: DayUseKind
  capacity: number
  price_cents: number | null
  payment_timing: DayUsePaymentTiming
  notes: string | null
  is_active: boolean
  /** Página em que as datas geradas por este molde nascem (dayuse_pages). */
  page_id?: string | null
  created_by: string | null
  created_at: string
}

/**
 * Carteira: crédito em DINHEIRO por (academia, aluno).
 *
 * Não confundir com `memberships.credits_balance`, que conta AULAS. Cache do
 * saldo — a verdade é `WalletTransaction`, e a escrita passa só pela RPC
 * `wallet_apply`. Chaveada por aluno e não por membership porque o avulso do
 * day use não tem vínculo com a arena.
 */
export interface Wallet {
  organization_id: string
  student_id: string
  balance_cents: number
  updated_at: string
}

/** Extrato da carteira. Positivo credita, negativo gasta. Não vence. */
export interface WalletTransaction {
  id: string
  organization_id: string
  student_id: string
  amount_cents: number
  reason: string
  source_table: string | null
  source_id: string | null
  created_by: string | null
  created_at: string
}

export interface DayUseBooking {
  id: string
  organization_id: string
  slot_id: string
  student_id: string
  status: 'confirmed' | 'cancelled' | 'pending_payment'
  booked_at: string
  cancelled_at: string | null
  /** Chave PIX de estorno informada na reserva. Copiada para DayUseRefund. */
  refund_pix_key: string | null
  refund_pix_owner: string | null
  /** Como foi paga — define o prazo de hold_until (lib/dayuse/paymentMethod.ts). */
  payment_method: DayUsePaymentMethod
  /**
   * Até quando a reserva pendente ocupa vaga. null = confirmada (sem prazo).
   * 30 min no Checkout Pro, 24h no PIX manual: o gargalo do segundo é humano.
   */
  hold_until: string | null
  /** Comprovante do PIX manual (bucket payment-receipts), conferido por admin. */
  receipt_url: string | null
  receipt_uploaded_at: string | null
}

/**
 * O que a academia DEVE devolver por um day use pago e cancelado.
 *
 * `amount_cents` cobre só a parte que entrou por gateway: o que foi pago com
 * saldo da carteira volta direto para a carteira no cancelamento, porque não há
 * PIX a fazer para devolver crédito interno.
 *
 * Mover dinheiro é ato humano — o app registra, guarda o comprovante e cobra a
 * confirmação do aluno; nada de chamar a API de refund do gateway sozinho.
 */
export interface DayUseRefund {
  id: string
  organization_id: string
  booking_id: string
  student_id: string
  amount_cents: number
  cause: 'arena_cancelou' | 'aluno_cancelou'
  /** Só o ALUNO troca para 'credito', e só enquanto pendente. */
  method: 'pix' | 'credito'
  pix_key: string | null
  pix_owner: string | null
  status: 'pendente' | 'pago' | 'confirmado' | 'creditado'
  proof_url: string | null
  paid_at: string | null
  paid_by: string | null
  confirmed_at: string | null
  created_at: string
}

export type WaitlistStatus = 'waiting' | 'offered' | 'accepted' | 'expired' | 'cancelled'

export interface Waitlist {
  id: string
  organization_id: string
  session_id: string
  student_id: string
  position: number
  status: WaitlistStatus
  joined_at: string
  notified_at: string | null
  created_at: string
}

// Joined types for UI
export interface ClassWithSession extends Class {
  sessions: ClassSession[]
  enrolled_count: number
}

export interface SessionWithClass extends ClassSession {
  class: Class
  bookings_count: number
}

// --- Liga (gamificação do aluno) -------------------------------------------
// A divisão é definida em lib/liga/divisions.ts junto da regra de movimentação: a
// regra pura não pode depender deste arquivo (que importa tipos de Supabase). Aqui só
// o alias, para que as telas não precisem importar de lib/liga.
import type { Division } from '@/lib/liga/divisions'

export type LigaDivision = Division

export type LigaPointReason =
  | 'attendance'
  | 'streak'
  | 'tournament_entry'
  | 'tournament_result'
  | 'manual'
  | 'kudos_given'
  | 'kudos_received'
  // Fontes extras: comportamento que ajuda a academia (features/liga/extraPoints.ts).
  | 'self_checkin'
  | 'cancel_in_time'
  | 'waitlist_accept'
  | 'early_booking'
  | 'profile_complete'
  | 'dayuse'

export interface LigaSeason {
  id: string
  organization_id: string
  starts_on: string // YYYY-MM-DD
  ends_on: string // YYYY-MM-DD
  status: 'active' | 'closed'
  created_at: string
}

export interface LigaPointEntry {
  id: string
  organization_id: string
  season_id: string
  student_id: string
  sport: string
  points: number
  reason: LigaPointReason
  source_id: string | null
  note: string | null
  awarded_by: string | null
  created_at: string
}

export interface LigaPrize {
  id: string
  organization_id: string
  season_id: string
  kind: 'leader' | 'promoted'
  position: number | null // só para kind 'leader'
  description: string
  credit_classes: number // 0 = só o prêmio em texto
  created_at: string
}

export interface LigaPrizeAward {
  id: string
  organization_id: string
  season_id: string
  student_id: string
  sport: string
  kind: 'leader' | 'promoted'
  position: number | null
  // Cópia congelada no fechamento: mudar o prêmio depois não reescreve o que foi dado.
  description: string
  credit_classes: number
  delivered: boolean
  delivered_at: string | null
  created_at: string
}

export interface LigaStanding {
  organization_id: string
  season_id: string
  student_id: string
  sport: string
  division: LigaDivision
  points: number
  streak_weeks: number
}

// Medalha conquistada. O catálogo (o que cada chave exige) mora em lib/liga/medals.ts:
// medalha é regra, não dado. Não vale ponto.
export interface LigaMedal {
  id: string
  organization_id: string
  student_id: string
  medal_key: string
  sport: string | null // null = medalha global (tempo de casa)
  earned_at: string
  seen_at: string | null // null = ainda não comemorada com o aluno
}
