// lib/duelos/season.test.ts
import { describe, it, expect } from 'vitest'
import { quarterBounds } from './season'

describe('quarterBounds', () => {
  it('traz o trimestre civil inteiro do dia, em YYYY-MM-DD', () => {
    expect(quarterBounds(new Date('2027-02-15T15:00:00Z'))).toEqual({
      startsOn: '2027-01-01',
      endsOn: '2027-03-31',
    })
    expect(quarterBounds(new Date('2027-05-10T15:00:00Z'))).toEqual({
      startsOn: '2027-04-01',
      endsOn: '2027-06-30',
    })
    expect(quarterBounds(new Date('2027-08-20T15:00:00Z'))).toEqual({
      startsOn: '2027-07-01',
      endsOn: '2027-09-30',
    })
    expect(quarterBounds(new Date('2027-11-05T15:00:00Z'))).toEqual({
      startsOn: '2027-10-01',
      endsOn: '2027-12-31',
    })
  })

  it('23:30 BRT do último dia do trimestre (UTC já no seguinte) ainda é o trimestre que acaba', () => {
    // 02:30 UTC de 01/04 = 23:30 de 31/03 em Brasília (UTC-3)
    expect(quarterBounds(new Date('2027-04-01T02:30:00Z'))).toEqual({
      startsOn: '2027-01-01',
      endsOn: '2027-03-31',
    })
  })

  it('03:30 UTC de 01/04 já é 00:30 BRT do dia 1º: abre o trimestre novo', () => {
    const b = quarterBounds(new Date('2027-04-01T03:30:00Z'))
    expect(b.startsOn).toBe('2027-04-01')
    expect(b.endsOn).toBe('2027-06-30')
  })

  it('a virada acontece às 03:00 UTC em ponto (meia-noite em Brasília)', () => {
    expect(quarterBounds(new Date('2027-04-01T02:59:59.999Z')).startsOn).toBe('2027-01-01')
    expect(quarterBounds(new Date('2027-04-01T03:00:00.000Z')).startsOn).toBe('2027-04-01')
  })

  it('vale nas quatro viradas do ano, inclusive onde o mês anterior tem 30 dias', () => {
    // Q1 -> Q2
    expect(quarterBounds(new Date('2027-04-01T02:59:59Z')).endsOn).toBe('2027-03-31')
    // Q2 -> Q3 (30/06 tem 30 dias: o fim do trimestre é 30, não 31)
    expect(quarterBounds(new Date('2027-07-01T02:59:59Z'))).toEqual({
      startsOn: '2027-04-01',
      endsOn: '2027-06-30',
    })
    expect(quarterBounds(new Date('2027-07-01T03:00:00Z')).startsOn).toBe('2027-07-01')
    // Q3 -> Q4
    expect(quarterBounds(new Date('2027-10-01T02:59:59Z'))).toEqual({
      startsOn: '2027-07-01',
      endsOn: '2027-09-30',
    })
    expect(quarterBounds(new Date('2027-10-01T03:00:00Z')).startsOn).toBe('2027-10-01')
  })

  it('virada do ano: 23:59 BRT de 31/12 é o 4º trimestre; a meia-noite abre o 1º do ano seguinte', () => {
    // 02:59 UTC de 01/01/2028 = 23:59 de 31/12/2027 em Brasília
    expect(quarterBounds(new Date('2028-01-01T02:59:00Z'))).toEqual({
      startsOn: '2027-10-01',
      endsOn: '2027-12-31',
    })
    expect(quarterBounds(new Date('2028-01-01T03:00:00Z'))).toEqual({
      startsOn: '2028-01-01',
      endsOn: '2028-03-31',
    })
  })

  it('ano bissexto: 29/02 está no 1º trimestre, que segue terminando em 31/03', () => {
    expect(quarterBounds(new Date('2028-02-29T12:00:00Z'))).toEqual({
      startsOn: '2028-01-01',
      endsOn: '2028-03-31',
    })
    // 29/02 às 23:30 BRT (02:30 UTC de 01/03) continua no mesmo trimestre
    expect(quarterBounds(new Date('2028-03-01T02:30:00Z')).startsOn).toBe('2028-01-01')
  })

  it('não depende do fuso do processo: usa o relógio de Brasília para o dia', () => {
    // 00:30 UTC de 01/07 ainda é 21:30 de 30/06 em Brasília (2º trimestre)
    expect(quarterBounds(new Date('2027-07-01T00:30:00Z')).startsOn).toBe('2027-04-01')
  })
})
