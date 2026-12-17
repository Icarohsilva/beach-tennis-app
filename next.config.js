// next.config.js
const { withSentryConfig } = require('@sentry/nextjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next 14.2: instrumentation.ts só roda com este flag (padrão só no Next 15).
  experimental: {
    instrumentationHook: true,
    // OCR do print de check-in (lib/checkin/receiptReader.ts): o tesseract.js
    // sobe um worker_thread a partir de arquivos do próprio pacote, que o
    // webpack quebraria ao empacotar.
    serverComponentsExternalPackages: ['tesseract.js'],
    // O OCR lê dois arquivos do disco em tempo de execução, e o rastreador da
    // Vercel não enxerga nenhum dos dois: o modelo de português e o motor .wasm
    // do Tesseract. Sem o .wasm o leitor não sobe e NÃO dá erro — o check-in
    // ficava girando (reproduzido escondendo os .wasm: trava até o teto de
    // receiptReader.ts). TODAS as variantes vão junto porque qual delas carrega
    // depende do processador da máquina (simd / relaxed simd). Só a rota onde
    // o aluno envia o check-in (a server action roda na função da /home)
    // precisa deles.
    outputFileTracingIncludes: {
      '/home': [
        './node_modules/@tesseract.js-data/por/4.0.0_best_int/**',
        './node_modules/tesseract.js-core/*.wasm',
      ],
      // Retrospectiva: o PNG do cartão usa a fonte Sora lida do disco
      // (features/retrospectiva/fonts.ts). O nome do arquivo é montado com um
      // template literal, então o rastreador da Vercel não o enxerga: sem isto a
      // rota funciona no `next dev` e quebra no deploy. A chave é um glob (picomatch)
      // e os colchetes vão escapados para valerem como texto: sem a barra, `[kind]`
      // é uma classe de caracteres. No Next 14.2.35 as duas formas casam com a rota
      // `/api/retrospectiva/card/[kind]` (medido com o picomatch do próprio Next, que
      // para a forma sem barra emite `(?:\[kind\]|[kind])`), mas a sem barra também
      // casaria `/card/k` e `/card/kind`. A escapada é a literal, e é a que não
      // depende dessa tolerância. Quem prova que a fonte entrou na função é o
      // `.nft.json` do build (ver "Retrospectiva 2026" em CLAUDE.md), não esta chave.
      '/api/retrospectiva/card/\\[kind\\]': ['./lib/retrospectiva/fonts/**'],
      // Duelos: o cartão do confronto usa a mesma Sora lida do disco (mesma armadilha acima).
      '/api/duelos/confronto/\\[adversario\\]/card': ['./lib/retrospectiva/fonts/**'],
    },
  },
  // Identidade da build, inlinada em tempo de build no bundle do cliente E no do
  // servidor. É o que permite detectar deploy novo: o navegador de quem está com o
  // app aberto há dias carrega o valor da build antiga, e /api/version — servida pelo
  // deploy novo — devolve o valor dele. Ver lib/version.ts.
  //
  // Só 12 caracteres do SHA: o valor aparece numa rota pública, e o commit inteiro
  // não precisa circular. Sem a env (dev, ou System Environment Variables desligadas
  // na Vercel) vira 'dev' e o mecanismo fica inerte, sem laço de reload.
  env: {
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || 'dev',
  },
  // Cabeçalhos de segurança de baixo risco. CSP e Permissions-Policy ficam de
  // fora de propósito: o app usa geolocalização (check-in), iframes de câmera,
  // Mercado Pago e Supabase, e uma política errada quebraria fluxo em produção.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ]
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
}

module.exports = withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // Só loga o upload de source maps em CI; sem SENTRY_AUTH_TOKEN o upload é pulado
  // (a captura de erro funciona mesmo sem source maps).
  silent: !process.env.CI,
})
