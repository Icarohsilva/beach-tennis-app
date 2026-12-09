// lib/brand.ts
// Identidade textual da PLATAFORMA (não da arena: a arena tem nome e logo próprios).
// Fonte única para o que o código novo precisa dizer da marca: o `Logo` do app e o rodapé
// das imagens da Retrospectiva leem daqui.
//
// O nome mudou de ArenaHub para ArenaOrbi. Os textos antigos espalhados pelas telas foram
// trocados no lugar; o que NÃO foi trocado de propósito (links, domínio, cookies, chaves de
// storage, UID do .ics, cobrança, textos jurídicos) está listado em "Marca ArenaOrbi" no
// CLAUDE.md, com o motivo de cada um.

export const BRAND = {
  name: 'ArenaOrbi',
  /** A wordmark é de duas cores: a primeira parte em areia clara, a segunda em areia dourada. */
  wordmark: { light: 'Arena', gold: 'Orbi' },
  /**
   * Slogan da plataforma ("Slogan: Gestão de arenas e academias", docs/marketing/reels/01-base-de-conhecimento-arenahub.md).
   * Está aqui para ser trocado num lugar só se o texto oficial for outro.
   */
  slogan: 'Gestão de arenas e academias',
} as const
