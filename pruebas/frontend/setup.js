// Se ejecuta antes de cada archivo de pruebas del frontend.
import { beforeEach, afterEach, vi } from 'vitest'

beforeEach(() => {
  localStorage.clear()
  // Los componentes escriben en consola (console.log / error); se silencia para leer mejor el resultado
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
