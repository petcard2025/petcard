// RF-003 · Recuperar contraseña — VETERINARIO (frontend)
// El veterinario recupera su contraseña desde la pantalla de ingreso del personal (/login-admin):
// correo → código de 6 dígitos → nueva contraseña. El frontend debe usar las rutas y campos que el backend espera.
import { describe, test, expect } from 'vitest'
import LoginAdmin from '@frontend/components/admin/login-admin.vue'
import { montar, simularFetch, llamadas, cuerpoDe, flushPromises, brecha } from '@pruebas/helpers/montaje.js'

async function abrirRecuperacion() {
  const fetchMock = simularFetch({
    'POST /auth/forgot-password': { message: 'Si el correo esta registrado, recibiras las instrucciones de recuperacion.' },
    'POST /auth/reset-password': { message: 'Contrasena actualizada exitosamente' },
    'POST /forgot-password': { message: 'ok (ruta equivocada)' },
    'POST /reset-password': { message: 'ok (ruta equivocada)' }
  })
  const { envoltura } = await montar(LoginAdmin)
  envoltura.vm.openForgotModal()
  await flushPromises()
  return { envoltura, fetchMock }
}

describe('RF-003 · Veterinario · formulario de recuperación', () => {
  test('el enlace "¿Olvidaste tu contraseña?" abre el formulario que pide el correo', async () => {
    simularFetch({})
    const { envoltura } = await montar(LoginAdmin)
    const enlace = envoltura.findAll('a').find(a => a.text().includes('Olvidaste'))
    await enlace.trigger('click')
    expect(envoltura.find('input[placeholder="Correo electrónico"]').exists()).toBe(true)
  })

  test('si no escribe el correo, pide que lo ingrese y no llama al servidor', async () => {
    const { envoltura, fetchMock } = await abrirRecuperacion()
    await envoltura.vm.requestReset()
    expect(envoltura.text()).toContain('Ingresa tu correo electrónico')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('al restablecer: exige completar todos los campos, que coincidan y mínimo 6 caracteres', async () => {
    const { envoltura, fetchMock } = await abrirRecuperacion()
    envoltura.vm.resetToken = '123456'
    envoltura.vm.newPassword = 'abc12'
    envoltura.vm.confirmPassword = 'abc12'
    await envoltura.vm.resetPassword()
    expect(envoltura.text()).toContain('al menos 6 caracteres')
    envoltura.vm.newPassword = 'abc123'
    envoltura.vm.confirmPassword = 'abc124'
    await envoltura.vm.resetPassword()
    expect(envoltura.text()).toContain('no coinciden')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('RF-003 · Veterinario · lo que el frontend debe enviar al backend', () => {
  brecha('pedir el código llama a POST /auth/forgot-password (hoy llama a /forgot-password y recibe 404)', async () => {
    const { envoltura, fetchMock } = await abrirRecuperacion()
    envoltura.vm.forgotEmail = 'vet@petcard.com'
    await envoltura.vm.requestReset()
    expect(llamadas(fetchMock, 'POST', '/auth/forgot-password')).toHaveLength(1)
  })

  brecha('restablecer llama a POST /auth/reset-password con el campo "codigo" que lee el backend (hoy usa /reset-password y el campo "token")', async () => {
    const { envoltura, fetchMock } = await abrirRecuperacion()
    envoltura.vm.resetToken = '123456'
    envoltura.vm.newPassword = 'abc123'
    envoltura.vm.confirmPassword = 'abc123'
    await envoltura.vm.resetPassword()
    const hechas = llamadas(fetchMock, 'POST', '/auth/reset-password')
    expect(hechas).toHaveLength(1)
    const [llamada] = hechas
    expect(cuerpoDe(llamada)).toMatchObject({ codigo: '123456', nuevaContrasena: 'abc123' })
  })

  brecha('el mensaje de confirmación no muestra ningún código en pantalla (hoy imprime "Token generado: …")', async () => {
    const { envoltura } = await abrirRecuperacion()
    envoltura.vm.forgotEmail = 'vet@petcard.com'
    await envoltura.vm.requestReset()
    expect(envoltura.text()).not.toContain('Token generado')
  })
})
