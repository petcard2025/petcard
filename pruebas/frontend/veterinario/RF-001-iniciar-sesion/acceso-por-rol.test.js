// RF-001 · Iniciar sesión — VETERINARIO (frontend)
// Cada rol entra a su propio panel y solo ve los módulos de su perfil: el guard del router y la redirección tras el login.
import { describe, test, expect, beforeEach, vi } from 'vitest'
import router from '@frontend/router/index.js'
import { iniciarSesionComo, usuarioDe, tokenFalso } from '@pruebas/helpers/montaje.js'

const ir = async (ruta) => { await router.push(ruta); return router.currentRoute.value.path }

beforeEach(async () => { await router.push('/'); })

describe('RF-001 · Veterinario · rutas de su panel', () => {
  test.each(['/veterinario-inicio', '/veterinario-citas', '/veterinario-alimentacion'])('con sesión de veterinario abre %s', async (ruta) => {
    iniciarSesionComo('veterinario')
    expect(await ir(ruta)).toBe(ruta)
  })

  test.each(['/veterinario-inicio', '/veterinario-citas', '/veterinario-alimentacion'])('sin sesión, %s lo manda al ingreso del personal (/login-admin)', async (ruta) => {
    expect(await ir(ruta)).toBe('/login-admin')
  })

  test.each(['/veterinario-inicio', '/veterinario-citas'])('un cliente con sesión no entra a %s: vuelve al inicio', async (ruta) => {
    iniciarSesionComo('cliente')
    expect(await ir(ruta)).toBe('/inicio')
  })
})

describe('RF-001 · Veterinario · no ve los módulos del administrador', () => {
  test.each(['/admin-inicio', '/admin-usuarios', '/admin-servicios', '/admin-mascotas', '/admin-citas', '/admin-carnet', '/admin-alimentacion', '/admin-notificaciones'])(
    'con sesión de veterinario, %s lo devuelve al inicio', async (ruta) => {
      iniciarSesionComo('veterinario')
      expect(await ir(ruta)).toBe('/inicio')
    })

  test('el administrador sí puede abrir los módulos de administración y también los del veterinario', async () => {
    iniciarSesionComo('administrador')
    expect(await ir('/admin-usuarios')).toBe('/admin-usuarios')
    expect(await ir('/veterinario-citas')).toBe('/veterinario-citas')
  })
})

describe('RF-001 · Veterinario · sesión y token', () => {
  test('el token de 8 horas es válido y uno vencido no lo es', async () => {
    const { isTokenValid, parseJwt } = await import('@frontend/utils/jwt.js')
    expect(isTokenValid(tokenFalso({}, 8 * 3600))).toBe(true)
    expect(isTokenValid(tokenFalso({}, -10))).toBe(false)
    const { exp } = parseJwt(tokenFalso({ Rol: 'veterinario' }, 8 * 3600))
    expect(exp * 1000 - Date.now()).toBeGreaterThan(7.9 * 3600 * 1000)
  })

  test('un token ilegible no abre sesión', async () => {
    const { isTokenValid } = await import('@frontend/utils/jwt.js')
    expect(isTokenValid('esto-no-es-un-token')).toBe(false)
    expect(isTokenValid(null)).toBe(false)
  })

  test('tras iniciar sesión, el veterinario es llevado a /veterinario-inicio y el administrador a /admin-inicio', async () => {
    const { mount } = await import('@vue/test-utils')
    const { useAuth } = await import('@frontend/composables/useAuth.js')
    const destinos = {}
    for (const rol of ['veterinario', 'administrador']) {
      iniciarSesionComo(rol)
      const Comp = { template: '<div />', setup() { return useAuth() } }
      const w = mount(Comp, { global: { plugins: [router] } })
      await router.push('/')
      w.vm.redirigirSegunRol()
      await vi.waitFor(() => expect(router.currentRoute.value.path).not.toBe('/'), { timeout: 5000 })
      destinos[rol] = router.currentRoute.value.path
    }
    expect(destinos).toEqual({ veterinario: '/veterinario-inicio', administrador: '/admin-inicio' })
  })
})
