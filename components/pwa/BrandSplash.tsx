'use client'

// components/pwa/BrandSplash.tsx
// Abertura animada do app instalado, refeita em CSS a partir do GIF que o dono mandou: a
// cúpula aparece como fio de luz, acende e enche de branco, um reflexo de lente desce da base
// até embaixo, e o nome "ArenaOrbi" entra com rastro. Dura ~2,8 s (a linha do tempo está em
// brandSplash.module.css).
//
// Quem decide SE ela aparece é o script de `lib/pwa/splash.ts`, que põe `data-splash` no
// <html> antes do primeiro desenho; sem o atributo o CSS mantém tudo em `display: none` (e o
// navegador nem baixa a imagem, que vem por `background-image`). A tela de abertura do
// sistema operacional (ícone sobre o azul) não dá para animar; esta assume logo depois, com
// o mesmo fundo.
//
// Nunca prende o app: sai sozinha quando a animação termina (`animationend`), some com um
// toque, e o próprio CSS a esconde ao fim mesmo que o JavaScript não chegue a rodar.
import { useState } from 'react'
import { BRAND } from '@/lib/brand'
import styles from './brandSplash.module.css'

export function BrandSplash() {
  const [done, setDone] = useState(false)
  if (done) return null

  return (
    <div
      className={styles.splash}
      data-brand-splash=""
      aria-hidden="true"
      onClick={() => setDone(true)}
      // `animationend` borbulha dos filhos: só o da própria abertura (a saída) encerra.
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) setDone(true)
      }}
    >
      <div className={styles.bg} />
      <div className={styles.stage}>
        <div className={styles.bloom} />
        <div className={styles.flareWide} />
        <div className={styles.dome}>
          <div className={`${styles.layer} ${styles.fillGlow}`} />
          <div className={`${styles.layer} ${styles.lineGlow}`} />
          <div className={`${styles.layer} ${styles.fill}`} />
          <div className={`${styles.layer} ${styles.line}`} />
          <div className={styles.spark} />
        </div>
        <div className={styles.name}>
          <span className={styles.light}>{BRAND.wordmark.light}</span>
          <span className={styles.gold}>{BRAND.wordmark.gold}</span>
        </div>
        <div className={styles.flareHot} />
        <div className={styles.flareCore} />
      </div>
    </div>
  )
}
