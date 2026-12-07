// app/_landing/CheckIcon.tsx
//
// Um único ícone de confirmação para toda a landing. O glifo de texto (U+2713)
// cai em fonte de fallback e já saiu como caixa vazia em PDF e Android, o que
// fazia item incluído parecer indisponível. SVG herda a cor do contexto.
export function CheckIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      <path d="M3 8.5l3.2 3.2L13 4.8" />
    </svg>
  )
}
