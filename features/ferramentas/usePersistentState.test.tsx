import { describe, it, expect, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePersistentState } from './usePersistentState'

beforeEach(() => localStorage.clear())

describe('usePersistentState', () => {
  it('começa no valor inicial quando nada foi salvo', () => {
    const { result } = renderHook(() => usePersistentState('k', { n: 1 }))
    expect(result.current[0]).toEqual({ n: 1 })
  })

  it('grava cada mudança no localStorage', () => {
    const { result } = renderHook(() => usePersistentState('k', 0))
    act(() => result.current[1](5))
    expect(JSON.parse(localStorage.getItem('k') as string)).toBe(5)
  })

  it('recupera o valor salvo ao reabrir (o celular bloqueou, o app recarregou)', () => {
    localStorage.setItem('k', JSON.stringify(7))
    const { result } = renderHook(() => usePersistentState('k', 0))
    expect(result.current[0]).toBe(7)
  })

  it('JSON corrompido cai no valor inicial em vez de quebrar a tela', () => {
    localStorage.setItem('k', '{nao-e-json')
    const { result } = renderHook(() => usePersistentState('k', 3))
    expect(result.current[0]).toBe(3)
  })

  it('reset volta ao inicial e reabrir também começa do zero', () => {
    localStorage.setItem('k', JSON.stringify(9))
    const { result } = renderHook(() => usePersistentState('k', 0))
    act(() => result.current[2]())
    expect(result.current[0]).toBe(0)
    expect(JSON.parse(localStorage.getItem('k') as string)).toBe(0)
  })
})
