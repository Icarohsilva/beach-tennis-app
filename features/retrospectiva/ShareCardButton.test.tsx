// features/retrospectiva/ShareCardButton.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react'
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

  it('enquanto gera, mostra "Gerando…" e marca o botão como ocupado (um segundo clique não compartilha de novo)', async () => {
    let finish: (r: ShareResult) => void = () => {}
    shareMock.mockReturnValue(new Promise<ShareResult>((resolve) => (finish = resolve)))
    render(<ShareCardButton kind="resumo" scope="aluno" />)

    fireEvent.click(botao())
    await waitFor(() => expect(botao()).toHaveAttribute('aria-disabled', 'true'))
    expect(botao()).toHaveTextContent('Gerando…')
    fireEvent.click(botao())
    expect(shareMock).toHaveBeenCalledTimes(1)

    finish('shared')
    await waitFor(() => expect(botao()).not.toHaveAttribute('aria-disabled'))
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
    expect(botao()).not.toHaveAttribute('aria-disabled')
  })

  it.each<ShareResult>(['shared', 'cancelled'])('"%s" não escreve mensagem nenhuma', async (result) => {
    shareMock.mockResolvedValue(result)
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    fireEvent.click(botao())
    await waitFor(() => expect(botao()).not.toHaveAttribute('aria-disabled'))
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

  it('sem key: trocar de cartão (kind) mantém o MESMO botão, e a mensagem do cartão anterior some', async () => {
    shareMock.mockResolvedValue('downloaded')
    const { rerender } = render(<ShareCardButton kind="treinos" scope="aluno" />)
    const antes = botao()
    fireEvent.click(antes)
    expect(await screen.findByText('Imagem baixada.')).toBeTruthy()

    rerender(<ShareCardButton kind="resumo" scope="aluno" />)
    expect(botao()).toBe(antes)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('trocar de cartão com o compartilhamento em andamento NÃO zera o "Gerando…"', async () => {
    let finish: (r: ShareResult) => void = () => {}
    shareMock.mockReturnValue(new Promise<ShareResult>((resolve) => (finish = resolve)))
    const { rerender } = render(<ShareCardButton kind="treinos" scope="aluno" />)
    fireEvent.click(botao())
    await waitFor(() => expect(botao()).toHaveAttribute('aria-disabled', 'true'))

    rerender(<ShareCardButton kind="resumo" scope="aluno" />)
    expect(botao()).toHaveAttribute('aria-disabled', 'true')
    expect(botao()).toHaveTextContent('Gerando…')
    // Um segundo clique não inicia outro compartilhamento.
    fireEvent.click(botao())
    expect(shareMock).toHaveBeenCalledTimes(1)

    finish('downloaded')
    await waitFor(() => expect(botao()).not.toHaveAttribute('aria-disabled'))
    // O resultado era do cartão que ele já deixou: a mensagem falaria de outro cartão.
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('voltando ao cartão de origem antes de o resultado chegar, a mensagem aparece', async () => {
    let finish: (r: ShareResult) => void = () => {}
    shareMock.mockReturnValue(new Promise<ShareResult>((resolve) => (finish = resolve)))
    const { rerender } = render(<ShareCardButton kind="treinos" scope="aluno" />)
    fireEvent.click(botao())
    rerender(<ShareCardButton kind="resumo" scope="aluno" />)
    rerender(<ShareCardButton kind="treinos" scope="aluno" />)
    finish('downloaded')
    expect(await screen.findByText('Imagem baixada.')).toBeTruthy()
  })

  it('onBusyChange avisa quando começa e quando termina', async () => {
    let finish: (r: ShareResult) => void = () => {}
    shareMock.mockReturnValue(new Promise<ShareResult>((resolve) => (finish = resolve)))
    const onBusyChange = vi.fn()
    render(<ShareCardButton kind="resumo" scope="aluno" onBusyChange={onBusyChange} />)
    expect(onBusyChange).not.toHaveBeenCalled()

    fireEvent.click(botao())
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true))

    finish('shared')
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false))
    expect(onBusyChange.mock.calls.map((call) => call[0])).toEqual([true, false])
  })

  it('desmontar com o compartilhamento em andamento libera quem estava esperando', async () => {
    shareMock.mockReturnValue(new Promise<ShareResult>(() => {}))
    const onBusyChange = vi.fn()
    const { unmount } = render(<ShareCardButton kind="resumo" scope="aluno" onBusyChange={onBusyChange} />)
    fireEvent.click(botao())
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true))
    unmount()
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
  })

  it('o botão se declara alvo de toque (pointer-events-auto) para valer dentro de um rodapé que ignora toques', () => {
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    expect(botao().className).toContain('pointer-events-auto')
    expect(screen.getByRole('status').className).not.toContain('pointer-events-auto')
  })

  it('ocupado, o botão continua focável: aria-disabled em vez de disabled, para não perder o foco do teclado', async () => {
    shareMock.mockReturnValue(new Promise<ShareResult>(() => {}))
    render(<ShareCardButton kind="resumo" scope="aluno" />)
    act(() => botao().focus())
    fireEvent.click(botao())
    await waitFor(() => expect(botao()).toHaveAttribute('aria-disabled', 'true'))
    expect(botao()).not.toBeDisabled()
    expect(document.activeElement).toBe(botao())
  })
})
