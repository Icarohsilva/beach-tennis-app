// lib/auth/safeNext.ts
// Destino de volta depois do login/cadastro (`?next=`). Só caminho relativo desta origem:
// `//host`, `https://host` e `/\host` são recusados, porque `next` vem da URL e repassá-lo cru
// é redirect aberto.
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null
  return raw
}

/** Acrescenta `?next=` a um caminho de auth, quando há destino seguro. */
export function withNext(path: string, next: string | null): string {
  return next ? `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}` : path
}
