'use client'
// features/perfil/AvatarForm.tsx
// Foto do perfil: aparece no ranking, na busca, nos convites e nos confrontos dos Duelos.
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import { compressImage } from '@/lib/utils/compressImage'
import { uploadMyAvatar, removeMyAvatar } from './avatarActions'

interface AvatarFormProps {
  name: string
  avatarUrl: string | null
}

export function AvatarForm({ name, avatarUrl }: AvatarFormProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function onPick(file: File | undefined) {
    if (!file) return
    setError(null)
    startTransition(async () => {
      const small = await compressImage(file, { maxSide: 512, quality: 0.85 })
      const fd = new FormData()
      fd.set('avatar', small)
      const res = await uploadMyAvatar(fd)
      if (res.error) setError(res.error)
      else router.refresh()
      if (inputRef.current) inputRef.current.value = ''
    })
  }

  function onRemove() {
    setError(null)
    startTransition(async () => {
      const res = await removeMyAvatar()
      if (res.error) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <PlayerAvatar name={name} src={avatarUrl} size="md" tone="brand" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">Foto do perfil</p>
          <p className="text-xs text-slate-400">Aparece nos Duelos: ranking, convites e confrontos.</p>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => onPick(e.target.files?.[0])}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={pending} onClick={() => inputRef.current?.click()}>
          {pending ? 'Enviando…' : avatarUrl ? 'Trocar foto' : 'Escolher foto'}
        </Button>
        {avatarUrl ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={onRemove}>
            Remover
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
    </div>
  )
}
