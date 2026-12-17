// lib/duelos/consent.ts
// Aceite para entrar nos Duelos (spec §7 "Sair dos Duelos" e §9 "Segurança e privacidade").
// Puro, sem I/O: a tela do aceite e a action `enterDuelos` leem daqui o mesmo texto e as mesmas
// regras. As constantes ficam FORA de `features/duelos/profileActions.ts` de propósito: tudo que
// um arquivo `'use server'` exporta vira endpoint público, e uma constante ali quebraria o build.
import { brtToday } from '@/lib/utils/gridSchedule'
import { isDuelSport, type DuelSport } from '@/lib/duelos/rules'

/**
 * Versão do texto aceito (`duel_profiles.terms_version`). É RASCUNHO: os Termos e a Política ainda
 * passam por revisão jurídica (spec §9 e §11), e o valor troca quando a versão final sair. Trocar
 * obriga todo mundo a aceitar de novo, porque sem o aceite da versão corrente o perfil não é
 * achável. A action recusa qualquer outro valor, então a tela nunca grava um aceite que não leu.
 */
export const DUEL_TERMS_VERSION = '2026-12-15-rascunho'

/**
 * O que outros jogadores veem de quem entra nos Duelos, na ordem em que o texto do aceite lista.
 * É a lista PROMETIDA à pessoa: o que a busca e o ranking devolvem tem de caber aqui. Telefone,
 * e-mail, dados de saúde e a data de nascimento nunca entram nela, porque nunca saem.
 */
export const DUEL_PUBLIC_FIELDS: string[] = [
  'Seu nome',
  'Sua foto',
  'Sua cidade',
  'Os esportes em que você aceita duelo',
  'As arenas em que você treina (só as listadas no Explorar)',
  'Sua posição e seus pontos no ranking',
]

/** Ano mínimo aceito na data de nascimento: barra digitação torta (0001, 1800), não impõe idade. */
const MIN_BIRTH_YEAR = 1900

/**
 * Valida a data de nascimento do aceite. Devolve a mensagem de erro, ou `null` se vale.
 *
 * Tem de ser uma data real no formato ISO (`YYYY-MM-DD`) e estar no PASSADO em horário de Brasília
 * (a Vercel roda em UTC, e entre 21h e meia-noite o dia UTC já virou). O dono escolheu não impor
 * idade mínima (spec §9), então nada aqui olha a idade: a data só existe para a revisão jurídica
 * ter alavanca depois, e nunca é exibida.
 */
export function birthDateError(raw: unknown, now: Date = new Date()): string | null {
  const invalid = 'Informe uma data de nascimento válida.'
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return invalid
  const [y, m, d] = raw.split('-').map(Number)
  // O Date resolve estouro (30/02 vira março), então a ida e volta é o que prova que a data existe.
  const parsed = new Date(Date.UTC(y, m - 1, d))
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
    return invalid
  }
  if (y < MIN_BIRTH_YEAR) return invalid
  // Comparação de texto: YYYY-MM-DD ordena como data.
  if (raw >= brtToday(now)) return 'A data de nascimento precisa estar no passado.'
  return null
}

/**
 * Esportes escolhidos no aceite, sem repetição e na ordem em que vieram. `null` se a entrada não é
 * uma lista, está vazia ou tem algo fora de `DUEL_SPORTS`: o servidor nunca grava esporte que a
 * lista não conhece, mesmo que o formulário tenha sido adulterado.
 */
export function parseDuelSports(raw: unknown): DuelSport[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const out: DuelSport[] = []
  for (const s of raw) {
    if (typeof s !== 'string' || !isDuelSport(s)) return null
    if (!out.includes(s)) out.push(s)
  }
  return out
}
