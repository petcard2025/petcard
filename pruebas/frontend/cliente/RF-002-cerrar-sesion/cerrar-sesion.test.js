// RF-002 · Cerrar sesión — CLIENTE (frontend)
import { describe, test, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import router from '@frontend/router/index.js'
import { useAuth } from '@frontend/composables/useAuth.js'
import { iniciarSesionComo } from '@pruebas/helpers/montaje.js'

beforeEach(async () => { await router.push('/') })

describe('RF-002 · Cliente · cerrar sesión', () => {
  test('borra la sesión y deja de abrir las pantallas protegidas', async () => {
    iniciarSesionComo('cliente')
    await router.push('/citas')
    expect(router.currentRoute.value.path).toBe('/citas')
    const w = mount({ template: '<div />', setup() { return useAuth() } }, { global: { plugins: [router] } })
    w.vm.cerrarSesion()
    expect(localStorage.getItem('petcard_token')).toBeNull()
    await router.push('/inicio')
    await router.push('/citas')
    expect(router.currentRoute.value.path).toBe('/login-usuario')
  })
})
