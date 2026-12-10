// RF-001 · Iniciar sesión — CLIENTE (frontend)
import { describe, test, expect, beforeEach } from 'vitest'
import router from '@frontend/router/index.js'
import { iniciarSesionComo } from '@pruebas/helpers/montaje.js'

const ir = async (ruta) => { await router.push(ruta); return router.currentRoute.value.path }
beforeEach(async () => { await router.push('/') })

describe('RF-001 · Cliente · acceso por rol', () => {
  test.each(['/citas', '/perfil'])('sin sesión, %s lleva al inicio de sesión del cliente', async (ruta) => {
    expect(await ir(ruta)).toBe('/login-usuario')
  })

  test.each(['/citas', '/perfil'])('con sesión de cliente abre %s', async (ruta) => {
    iniciarSesionComo('cliente')
    expect(await ir(ruta)).toBe(ruta)
  })

  test.each(['/admin-usuarios', '/veterinario-citas'])('el cliente no entra a %s: vuelve al inicio', async (ruta) => {
    iniciarSesionComo('cliente')
    expect(await ir(ruta)).toBe('/inicio')
  })
})
