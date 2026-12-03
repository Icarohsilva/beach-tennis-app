'use client'
import { useEffect, useState } from 'react'

const IMAGES = [
  '/auth-backgrounds/01.jpg',
  '/auth-backgrounds/02.jpg',
  '/auth-backgrounds/03.jpg',
  '/auth-backgrounds/04.jpg',
  '/auth-backgrounds/05.jpg',
  '/auth-backgrounds/06.jpg',
  '/auth-backgrounds/07.jpg',
  '/auth-backgrounds/08.jpg',
  '/auth-backgrounds/09.jpg',
  '/auth-backgrounds/10.jpg',
]

/**
 * Foto de fundo full-bleed para as telas de autenticação, sorteada uma vez por
 * carregamento. O sorteio acontece só no `useEffect` (depois do primeiro paint),
 * nunca durante o render: se o servidor e o cliente sorteassem cada um a sua, o
 * React acusaria mismatch de hidratação. Antes do efeito rodar, não renderiza
 * nada — a tela mostra só o fundo sólido que já existia, sem flash de foto errada.
 */
export function AuthPhotoBackground() {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    setSrc(IMAGES[Math.floor(Math.random() * IMAGES.length)])
  }, [])

  if (!src) return null

  return (
    <div
      aria-hidden
      className="fixed inset-0 -z-10 bg-cover bg-center"
      style={{
        backgroundImage: `linear-gradient(180deg, rgba(4,6,13,0.2), rgba(4,6,13,0.55)), url('${src}')`,
      }}
    />
  )
}
