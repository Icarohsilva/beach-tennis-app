import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SPLASH_ATTRIBUTE, SPLASH_SCRIPT, SPLASH_STORAGE_KEY } from './splash'

/** Roda o script inline exatamente como o navegador roda: sem importar nada dele. */
function runScript() {
  new Function(SPLASH_SCRIPT)()
}

function standalone(on: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: on && q.includes('standalone') })),
  )
}

const ligada = () => document.documentElement.hasAttribute(SPLASH_ATTRIBUTE)

beforeEach(() => {
  document.documentElement.removeAttribute(SPLASH_ATTRIBUTE)
  sessionStorage.clear()
  window.history.pushState({}, '', '/')
  standalone(false)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SPLASH_SCRIPT (quando a abertura animada aparece)', () => {
  it('no navegador comum não liga: seria só atraso na frente da landing e do login', () => {
    runScript()
    expect(ligada()).toBe(false)
  })

  it('no app instalado liga na primeira abertura da sessão e marca como vista', () => {
    standalone(true)
    runScript()
    expect(ligada()).toBe(true)
    expect(sessionStorage.getItem(SPLASH_STORAGE_KEY)).toBe('1')
  })

  it('no app instalado não repete na mesma sessão (voltar do segundo plano)', () => {
    standalone(true)
    runScript()
    document.documentElement.removeAttribute(SPLASH_ATTRIBUTE) // outra carga de página
    runScript()
    expect(ligada()).toBe(false)
  })

  it('no iPhone, `navigator.standalone` conta como app instalado', () => {
    vi.stubGlobal('navigator', { ...navigator, standalone: true })
    runScript()
    expect(ligada()).toBe(true)
  })

  it('?splash=1 força em qualquer lugar, mesmo já vista (é a pré-visualização)', () => {
    sessionStorage.setItem(SPLASH_STORAGE_KEY, '1')
    window.history.pushState({}, '', '/inicio?splash=1')
    runScript()
    expect(ligada()).toBe(true)
  })

  it('outro valor de splash não força', () => {
    window.history.pushState({}, '', '/?splash=10&x=1')
    runScript()
    expect(ligada()).toBe(false)
  })

  it('sessionStorage bloqueado não derruba a página: liga no app instalado', () => {
    standalone(true)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(runScript).not.toThrow()
    expect(ligada()).toBe(true)
    vi.restoreAllMocks()
  })

  it('sem matchMedia (navegador muito antigo) não lança e não liga', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(runScript).not.toThrow()
    expect(ligada()).toBe(false)
  })
})
