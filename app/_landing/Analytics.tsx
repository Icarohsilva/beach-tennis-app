// app/_landing/Analytics.tsx
//
// Umami Cloud: medição sem cookie, então o aviso do site ("só cookies
// essenciais, sem rastreamento") continua verdadeiro. Vive só na landing, e
// não no layout raiz, para não medir a área logada de aluno e de admin.
// data-domains restringe a contagem ao domínio de produção: preview da Vercel
// e localhost carregam o script mas não registram nada. next/script (e não um
// <script> cru) porque um script inserido pelo React numa navegação client-side
// para "/" nunca executa.
import Script from 'next/script'

export function Analytics() {
  return (
    <Script
      defer
      strategy="afterInteractive"
      src="https://cloud.umami.is/script.js"
      data-website-id="a0b9417e-f980-4e3f-9698-ed2972260dc5"
      data-domains="arenahub.website"
    />
  )
}
