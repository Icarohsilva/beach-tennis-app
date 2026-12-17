// lib/utils/safeNext.ts
// Destino de retorno (`?next=`) vindo da URL. Só caminho desta origem: `//host`,
// `/\host` e `https://host` são redirect aberto. Caracteres de controle (tab, LF, CR...)
// também: o navegador os REMOVE ao interpretar a URL, então `/\t/evil.com` vira `//evil.com`.
// A checagem roda no valor cru e no decodificado uma vez (`/%09/evil.com`).
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/

function unsafe(v: string): boolean {
  return !v.startsWith('/') || v.startsWith('//') || CONTROL_OR_BACKSLASH.test(v)
}

export function safeNext(raw: string | null | undefined, fallback: string): string {
  if (typeof raw !== 'string' || unsafe(raw)) return fallback
  let decoded: string
  try { decoded = decodeURIComponent(raw) } catch { return fallback }
  return unsafe(decoded) ? fallback : raw
}
