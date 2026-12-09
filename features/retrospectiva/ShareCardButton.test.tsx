// features/retrospectiva/ShareCardButton.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import type { ShareResult } from '@/lib/retrospectiva/share'

vi.mock('@/lib/retrospectiva/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/retrospectiva/share')>()),
  shareCardImage: vi.fn(),
}))

import { shareCardImage } from '@/lib/retrospectiva/share'
import { ShareCardButton } from './ShareCardButton'

const shareMock = vi.mocked(shareCardImage)

beforeEach(() => {
  shareMock.mockReset()
})

afterEach(() => {
  cleanup()
})

const botao = () => screen.getByRole('button', { name: 'Compartilhar este cartão' })

describe('ShareCardButton', () => {
  it('é um botão com o texto "Compartilhar" e o nome acessível "Compartilhar este cartão"', () => {
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    expect(botao()).toHaveTextContent('Compartilhar')
  })

  it('compartilha a imagem do cartão do aluno, sem query de escopo', async () => {
    shareMock.mockResolvedValue('shared')
    render(<ShareCardButton kind="treinos" scope="aluno" />)
    fireEvent.click(botao())
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1))
    expect(shareMock).toHaveBeenCalledWith('/api/retrospectiva/card/treinos', 'retrospectiva-2026-treinos.png')
  })

  it('no escopo da arena a URL leva ?escopo=arena', async () => {
    shareMock.mockResolvedValue('shared')
    render(<ShareCardButton kind="arena_numeros" scope="arena" />)
    fireEvent.click(botao())
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1))
    expect(shareMock).toHaveBeenCalledWith(
      '/api/retrospectiva/card/arena_numeros?escopo=arena',
      'retrospectiva-2026-arena_numeros.png',
    )
  })

  it('enquanto gera, mostra "Gerando…" e desabilita o botão (um segundo clique não compartilha de novo)', async () => {
    let finish: (r: ShareResult) => void = () => {}
    shareMock.mockReturnValue(new Promise<ShareResult>((resolve) => (finish = resolve)))
    render(<ShareCardButton kind="resumo" scope="aluno" />)

    fireEvent.click(botao())
    await waitFor(() => expect(botao()).toBeDisabled())
    expect(botao()).toHaveTextContent('Gerando…')
    fireEvent.click(botao())
    expect(shareMock).toHaveBeenCalledTimes(1)

    finish('shared')
    await waitFor(() => expect(botao()).toBeEnabled())
    expect(botao()).toHaveTextContent('Compartilhar')
  })

  it('"downloaded" avisa que a imagem foi baixada', async () => {
    shareMock.mockResolvedValue('downloaded')
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    fireEvent.click(botao())
    expect(await screen.findByText('Imagem baixada.')).toBeTruthy()
    expect(screen.getByRole('status')).toHaveTextContent('Imagem baixada.')
  })

  it('"error" mostra a mensagem de falha e deixa tentar de novo', async () => {
    shareMock.mockResolvedValue('error')
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    fireEvent.click(botao())
    expect(await screen.findByText('Não foi possível gerar a imagem. Tente de novo.')).toBeTruthy()
    expect(botao()).toBeEnabled()
  })

  it.each<ShareResult>(['shared', 'cancelled'])('"%s" não escreve mensagem nenhuma', async (result) => {
    shareMock.mockResolvedValue(result)
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    fireEvent.click(botao())
    await waitFor(() => expect(botao()).toBeEnabled())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('uma mensagem antiga some quando o aluno tenta de novo', async () => {
    shareMock.mockResolvedValueOnce('error').mockResolvedValueOnce('cancelled')
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    fireEvent.click(botao())
    await screen.findByText('Não foi possível gerar a imagem. Tente de novo.')
    fireEvent.click(botao())
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement())
  })
})
