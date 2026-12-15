// lib/utils/safeNext.ts
// Destino de retorno (`?next=`) vindo da URL. Só caminho desta origem: `//host`,
// `/\host` (o navegador trata `\` como `/`) e `https://host` são redirect aberto.
export function safeNext(raw: string | null | undefined, fallback: string): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return fallback
  if (raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  return raw
}
