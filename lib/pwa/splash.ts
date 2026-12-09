// lib/pwa/splash.ts
// Quando a abertura animada do app aparece. A decisão tem de sair ANTES do primeiro
// desenho (senão o app piscaria por uns instantes e só depois a animação cobriria), então
// ela roda como script inline no <body>, na análise do HTML, e deixa um atributo no
// <html> que o CSS de `components/pwa/BrandSplash` lê. Mesmo padrão do script do
// `beforeinstallprompt` no layout raiz.
//
// Regras:
//  - só no app INSTALADO (`display-mode: standalone`, ou `navigator.standalone` no iPhone).
//    No navegador a abertura seria só um atraso de 3 s na frente da landing e do login;
//  - uma vez por sessão (`sessionStorage`): acordar o app do segundo plano não repete,
//    abri-lo de novo depois de fechado (sessão nova) sim;
//  - `?splash=1` força em qualquer lugar. É como se pré-visualiza no celular ou no
//    navegador sem instalar nada.

/** Chave do `sessionStorage` que marca a abertura já mostrada nesta sessão. */
export const SPLASH_STORAGE_KEY = 'arenaorbi_splash_seen'

/** Atributo no <html> que liga a abertura (o CSS do componente depende dele). */
export const SPLASH_ATTRIBUTE = 'data-splash'

/**
 * ES5 de propósito e sem dependência: roda inline, antes de qualquer bundle. Nunca lança
 * (um `sessionStorage` bloqueado, por exemplo, só deixa a abertura valer em toda carga).
 */
export const SPLASH_SCRIPT =
  '(function(){try{' +
  'var d=document.documentElement;' +
  `var K=${JSON.stringify(SPLASH_STORAGE_KEY)};` +
  'var force=/[?&]splash=1(&|$)/.test(location.search);' +
  "var app=(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;" +
  'var seen=false;try{seen=!!sessionStorage.getItem(K)}catch(e){}' +
  'if(force||(app&&!seen)){' +
  `d.setAttribute(${JSON.stringify(SPLASH_ATTRIBUTE)},'1');` +
  "try{sessionStorage.setItem(K,'1')}catch(e){}" +
  '}' +
  '}catch(e){}})();'
