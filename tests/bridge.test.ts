import { describe, expect, it } from 'vitest'
import { origenValido, textoDeHtml, urlPermitida } from '../server/bridge'

describe('puente local', () => {
  it('solo navega https en sitios permitidos', () => {
    expect(urlPermitida('https://www.dian.gov.co/x')?.hostname).toBe('www.dian.gov.co')
    for (const u of ['http://www.dian.gov.co', 'https://dian.gov.co.malo.com', 'https://malodian.gov.co', 'https://u:p@dian.gov.co', 'https://dian.gov.co:8080', 'https://127.0.0.1', 'file:///c:/x', 'x']) expect(urlPermitida(u), u).toBeNull()
  })
  it('rechaza otros orígenes y hosts', () => {
    const h = (headers: Record<string, string>) => origenValido({ headers })
    expect(h({ host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173' })).toBe(true)
    expect(h({ host: '127.0.0.1:5173', origin: 'https://malo.com' })).toBe(false)
    expect(h({ host: 'malo.com' })).toBe(false)
    expect(h({ host: 'localhost:5173', 'sec-fetch-site': 'cross-site' })).toBe(false)
  })
  it('extrae texto sin scripts', () => expect(textoDeHtml('<head><title>A &amp; B</title></head><script>x()</script><p>Hola&nbsp;<b>mundo</b></p><p>&#243;</p>')).toEqual({ titulo: 'A & B', texto: 'Hola mundo\nó' }))
})
