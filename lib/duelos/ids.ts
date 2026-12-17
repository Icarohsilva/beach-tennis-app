// lib/duelos/ids.ts
// Os ids dos Duelos (duelo, vaga, jogador, denúncia) chegam às actions vindos do cliente. Um texto
// que não é uuid faz o Postgres responder 22P02 ("invalid input syntax for type uuid"): a action
// devolveria o erro genérico e mandaria ao Sentry um "erro" que é só lixo na entrada. Conferir antes
// deixa a resposta igual à de id inexistente, sem tocar no banco.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}
