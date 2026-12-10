// RF-005 · Iniciar sesión como administrador — VETERINARIO (frontend)
// El veterinario entra por la pantalla de ingreso del personal y llega a SU panel (no al de administración).
import { describe, test, expect, vi } from 'vitest'
import LoginAdmin from '@frontend/components/admin/login-admin.vue'
import { montar, simularFetch, responder, llamadas, cuerpoDe, usuarioDe, tokenFalso, flushPromises } from '@pruebas/helpers/montaje.js'

const llenar = async (envoltura, correo, clave) => {
  await envoltura.find('input[type="email"]').setValue(correo)
  await envoltura.find('input[placeholder="Tu contraseña"]').setValue(clave)
}
const entrar = (envoltura) => envoltura.find('button.btn-primary.btn-full').trigger('click')

describe('RF-005 · Veterinario · ingreso del personal', () => {
  test('con credenciales válidas guarda la sesión y lo lleva a /veterinario-inicio', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const vet = usuarioDe('veterinario')
    const fetchMock = simularFetch({ 'POST /auth/login-admin': { message: 'Login admin exitoso', token: tokenFalso({ Rol: 'veterinario' }), usuario: vet } })
    const { envoltura, router } = await montar(LoginAdmin)
    await llenar(envoltura, 'vet@petcard.com', 'Clave1234')
    await entrar(envoltura)
    await flushPromises()
    expect(cuerpoDe(llamadas(fetchMock, 'POST', '/auth/login-admin')[0])).toEqual({ Correo: 'vet@petcard.com', Contrasena: 'Clave1234' })
    expect(JSON.parse(localStorage.getItem('petcard_usuario_actual')).Rol).toBe('veterinario')
    expect(localStorage.getItem('petcard_token')).toBeTruthy()
    expect(envoltura.text()).toContain('Bienvenido Dr.')
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/veterinario-inicio')
  })

  test('credenciales incorrectas: muestra el mensaje genérico y no guarda sesión', async () => {
    simularFetch({ 'POST /auth/login-admin': responder(401, { error: 'Correo o contrasena incorrectos' }) })
    const { envoltura } = await montar(LoginAdmin)
    await llenar(envoltura, 'vet@petcard.com', 'mala')
    await entrar(envoltura)
    await flushPromises()
    expect(envoltura.text()).toContain('Correo o contrasena incorrectos')
    expect(localStorage.getItem('petcard_token')).toBeNull()
  })

  test('una cuenta de cliente (credenciales válidas) no entra al panel: se muestra el mensaje de falta de permisos', async () => {
    simularFetch({ 'POST /auth/login-admin': responder(403, { error: 'Esta cuenta no tiene permisos de acceso al panel.' }) })
    const { envoltura } = await montar(LoginAdmin)
    await llenar(envoltura, 'ana@gmail.com', 'Clave1234')
    await entrar(envoltura)
    await flushPromises()
    expect(envoltura.text()).toContain('no tiene permisos')
    expect(localStorage.getItem('petcard_usuario_actual')).toBeNull()
  })

  test('sin correo o sin contraseña no se llama al servidor y se pide el dato', async () => {
    const fetchMock = simularFetch({})
    const { envoltura } = await montar(LoginAdmin)
    await entrar(envoltura)
    expect(envoltura.text()).toContain('ingresa tu correo')
    await envoltura.find('input[type="email"]').setValue('vet@petcard.com')
    await entrar(envoltura)
    expect(envoltura.text()).toContain('ingresa tu contraseña')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('el botón del ojo alterna entre mostrar y ocultar la contraseña', async () => {
    simularFetch({})
    const { envoltura } = await montar(LoginAdmin)
    const clave = () => envoltura.find('input[placeholder="Tu contraseña"]')
    expect(clave().attributes('type')).toBe('password')
    await envoltura.find('button.input-icon').trigger('click')
    expect(clave().attributes('type')).toBe('text')
    await envoltura.find('button.input-icon').trigger('click')
    expect(clave().attributes('type')).toBe('password')
  })
})
