import { describe, expect, it } from 'vitest'
import {
  RENTAL_SLOT_TAKEN_MESSAGE,
  RENTAL_BUSY_RETRY_MESSAGE,
  rentalErrorMessage,
  rentalStatusLabel,
  rentalCancelNotice,
  rentalWhatsAppText,
  whatsAppUrl,
} from './messages'

describe('rentalErrorMessage', () => {
  it('SLOT_TAKEN vira o texto de horário tomado', () => {
    expect(RENTAL_SLOT_TAKEN_MESSAGE).toBe('Esse horário acabou de ser reservado. Escolha outro.')
    expect(rentalErrorMessage('SLOT_TAKEN')).toBe(RENTAL_SLOT_TAKEN_MESSAGE)
  })
  it('acha o código dentro da mensagem do Postgres', () => {
    expect(rentalErrorMessage('ERROR: SLOT_TAKEN (P0001)')).toBe(RENTAL_SLOT_TAKEN_MESSAGE)
  })
  it('COUPON_EXHAUSTED', () => {
    expect(rentalErrorMessage('COUPON_EXHAUSTED')).toBe('Este cupom já foi usado o máximo de vezes.')
  })
  it('SPACE_NOT_RENTABLE', () => {
    expect(rentalErrorMessage('SPACE_NOT_RENTABLE')).toBe('Este espaço não está disponível para aluguel.')
  })
  it('INSUFFICIENT_BALANCE', () => {
    expect(rentalErrorMessage('INSUFFICIENT_BALANCE')).toBe(
      'Seu saldo mudou e não cobre mais esta parte. Confira e tente de novo.',
    )
  })
  it('INVALID_PERIOD', () => {
    expect(rentalErrorMessage('INVALID_PERIOD')).toBe('Horário inválido. Escolha outro.')
  })
  it('deadlock persistente vira "tente novamente"', () => {
    expect(rentalErrorMessage('deadlock detected')).toBe(RENTAL_BUSY_RETRY_MESSAGE)
    expect(RENTAL_BUSY_RETRY_MESSAGE).toMatch(/Tente novamente/)
  })
  it('qualquer outro erro: texto genérico', () => {
    expect(rentalErrorMessage('boom')).toBe('Não foi possível reservar. Tente novamente.')
    expect(rentalErrorMessage('')).toBe('Não foi possível reservar. Tente novamente.')
  })
})

describe('rentalStatusLabel', () => {
  const base = {
    status: 'holding' as const,
    payment_status: 'pending' as const,
    payment_method: 'pix_manual' as const,
    receipt_uploaded_at: null,
  }
  it('PIX manual sem comprovante: aguardando pagamento', () => {
    expect(rentalStatusLabel(base)).toBe('Aguardando pagamento')
  })
  it('PIX manual com comprovante: em análise', () => {
    expect(rentalStatusLabel({ ...base, receipt_uploaded_at: '2026-12-10T10:00:00Z' })).toBe(
      'Comprovante em análise',
    )
  })
  it('Mercado Pago aguardando', () => {
    expect(rentalStatusLabel({ ...base, payment_method: 'mercadopago' })).toBe('Aguardando pagamento')
  })
  it('confirmada na arena e pendente: pagar na arena', () => {
    expect(
      rentalStatusLabel({ ...base, status: 'confirmed', payment_method: 'on_site', payment_status: 'pending' }),
    ).toBe('Pagar na arena')
  })
  it('confirmada e paga', () => {
    expect(
      rentalStatusLabel({ ...base, status: 'confirmed', payment_method: 'mercadopago', payment_status: 'paid' }),
    ).toBe('Confirmada')
  })
  it('gratuita confirmada', () => {
    expect(
      rentalStatusLabel({ ...base, status: 'confirmed', payment_method: 'free', payment_status: 'not_required' }),
    ).toBe('Confirmada')
  })
  it('cancelada e expirada', () => {
    expect(rentalStatusLabel({ ...base, status: 'cancelled' })).toBe('Cancelada')
    expect(rentalStatusLabel({ ...base, status: 'expired' })).toBe('Expirou')
  })
})

describe('rentalCancelNotice', () => {
  const base = {
    date: '2026-12-20',
    start_time: '18:00:00',
    created_at: '2026-12-17T12:00:00Z',
  } as never

  it('sem nada pago: só libera o horário', () => {
    expect(rentalCancelNotice(base, 0, 5, '2026-12-18T13:00:00Z')).toBe(
      'Cancelar libera o horário para outra pessoa.',
    )
  })

  it('pago e dentro da janela: o valor volta', () => {
    expect(rentalCancelNotice(base, 8000, 5, '2026-12-18T13:00:00Z')).toContain('devolvido')
  })

  it('pago e fora da janela (2h antes, janela de 5h, reserva antiga): avisa antes do clique', () => {
    expect(rentalCancelNotice(base, 8000, 5, '2026-12-20T19:00:00Z')).toContain('fora do prazo de 5h')
  })
})

describe('rentalWhatsAppText', () => {
  const base = {
    customerName: 'Maria Souza', spaceName: 'Quadra 1', date: '2026-12-14',
    start: '18:00:00', end: '19:30', totalCents: 12000,
  }
  it('cobrança traz nome, espaço, dia, horário e valor', () => {
    const t = rentalWhatsAppText({ ...base, kind: 'cobranca' })
    expect(t).toContain('Maria')
    expect(t).toContain('Quadra 1')
    expect(t).toContain('seg 14/12')
    expect(t).toContain('18:00–19:30')
    expect(t).toContain('R$ 120,00')
  })
  it('cancelamento leva o motivo', () => {
    expect(rentalWhatsAppText({ ...base, kind: 'cancelamento', reason: 'chuva' })).toContain('Motivo: chuva.')
  })
  it('comprovante recebido não diz que está confirmado', () => {
    const t = rentalWhatsAppText({ ...base, kind: 'comprovante_recebido' })
    expect(t).toContain('conferindo')
    expect(t).toContain('horário fica seu')
    expect(t).not.toMatch(/confirmado/i)
  })
  it('whatsAppUrl põe o DDI 55', () => {
    expect(whatsAppUrl('(31) 99999-0000', 'oi')).toBe('https://wa.me/5531999990000?text=oi')
  })
})
