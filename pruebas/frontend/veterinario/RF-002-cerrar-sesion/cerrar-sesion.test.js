// RF-002 · Cerrar sesión — VETERINARIO (frontend)
// Al cerrar sesión se borra el token del dispositivo, las pantallas protegidas dejan de abrirse y el sistema lleva al usuario fuera del panel.
import { describe, test, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import router from '@frontend/router/index.js'
import { useAuth } from '@frontend/composables/useAuth.js'
import VeterinarioCitas from '@frontend/components/veterinario/veterinario-citas.vue'
import { iniciarSesionComo, simularFetch, montar, flushPromises, brecha } from '@pruebas/helpers/montaje.js'

const conAuth = () => {
  const Comp = { template: '<div />', setup() { return useAuth() } }
  return mount(Comp, { global: { plugins: [router] } })
}

beforeEach(async () => { await router.push('/') })

describe('RF-002 · Veterinario · cerrar sesión', () => {
  test('borra el token y los datos de la sesión del dispositivo', () => {
    iniciarSesionComo('veterinario')
    localStorage.setItem('petcard_admin_actual', '{"Nombre":"Dr. Pérez"}')
    const w = conAuth()
    w.vm.cerrarSesion()
    expect(localStorage.getItem('petcard_token')).toBeNull()
    expect(localStorage.getItem('petcard_usuario_actual')).toBeNull()
    expect(localStorage.getItem('petcard_admin_actual')).toBeNull()
    expect(w.vm.isAuthenticated).toBe(false)
  })

  test('después de cerrar sesión, las pantallas protegidas del veterinario dejan de abrirse', async () => {
    iniciarSesionComo('veterinario')
    await router.push('/veterinario-citas')
    expect(router.currentRoute.value.path).toBe('/veterinario-citas')
    conAuth().vm.cerrarSesion()
    await router.push('/inicio')                      // el sistema lo saca del panel
    await router.push('/veterinario-citas')           // intenta volver a la pantalla protegida
    expect(router.currentRoute.value.path).toBe('/login-admin')
  })

  test('la opción "Cerrar Sesión" está disponible en la pantalla de citas del veterinario', async () => {
    simularFetch({ 'GET /citas': [] })
    const { envoltura } = await montar(VeterinarioCitas, { rol: 'veterinario' })
    const boton = envoltura.findAll('button').find(b => b.text().includes('Cerrar Sesión'))
    expect(boton).toBeTruthy()
    await boton.trigger('click')
    expect(localStorage.getItem('petcard_token')).toBeNull()
  })

  brecha('tras cerrar sesión el sistema lleva al INICIO DE SESIÓN (hoy lleva a /inicio)', async () => {
    iniciarSesionComo('veterinario')
    await router.push('/veterinario-citas')
    conAuth().vm.cerrarSesion()
    await flushPromises()
    await new Promise(r => setTimeout(r, 20))
    expect(router.currentRoute.value.path).toMatch(/login/)
  })
})
