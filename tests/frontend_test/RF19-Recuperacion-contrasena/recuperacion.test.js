// Frontend - RF19: Recuperación de contraseña (modal de los dos inicios de sesión)
// test.failing = DEFECTO conocido. Cuando se corrija, cambiar a it().
import { mount, flushPromises } from '@vue/test-utils'
import LoginUsuario from '@/components/usuario/login-usuario.vue'
import LoginAdmin from '@/components/admin/login-admin.vue'
import { API_URL } from '@/api'

const respuesta = (ok, cuerpo = {}) => ({ ok, json: async () => cuerpo })

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {})
  global.fetch = jest.fn().mockResolvedValue(respuesta(true, { message: 'ok' }))
})
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
  delete global.fetch
})

const abrirModal = async (componente = LoginUsuario) => {
  const w = mount(componente)
  w.vm.openForgotModal()
  await flushPromises()
  return w
}
const enviarCorreo = async (w) => {
  await w.find('.modal-body input[type="email"]').setValue('ana@gmail.com')
  await w.find('.modal-body button').trigger('click')
  await flushPromises()
}
const enviarClave = async (w, clave = 'ClaveNueva2!', confirmacion = clave) => {
  const [codigo, nueva, repetir] = w.findAll('.modal-body input')
  await codigo.setValue('123456')
  await nueva.setValue(clave)
  await repetir.setValue(confirmacion)
  await w.find('.modal-body button').trigger('click')
  await flushPromises()
}

describe.each([['usuario', LoginUsuario], ['administrador', LoginAdmin]])('RF19 · Modal de %s', (_, componente) => {
  it('CP-13: pide el correo antes de enviar', async () => {
    const w = await abrirModal(componente)
    await w.find('.modal-body button').trigger('click')
    expect(w.text()).toContain('Ingresa tu correo electrónico')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it.each([
    ['claves distintas', 'ClaveNueva2!', 'Otra123!', 'Las contraseñas no coinciden'],
    ['clave corta', '12345', '12345', 'al menos 6 caracteres']
  ])('CP-14: no envía con %s', async (__, clave, confirmacion, aviso) => {
    const w = await abrirModal(componente)
    await enviarCorreo(w)
    global.fetch.mockClear()
    await enviarClave(w, clave, confirmacion)
    expect(w.text()).toContain(aviso)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('CP-15: muestra el error de un token inválido o vencido', async () => {
    const w = await abrirModal(componente)
    await enviarCorreo(w)
    global.fetch.mockResolvedValue(respuesta(false, { error: 'Codigo invalido o expirado' }))
    await enviarClave(w)
    expect(w.text()).toContain('Codigo invalido o expirado')
  })

  it('CP-16: al cambiar la clave confirma y cierra el modal', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const w = await abrirModal(componente)
    await enviarCorreo(w)
    await enviarClave(w)
    expect(w.text()).toContain('Contraseña actualizada exitosamente')
    jest.advanceTimersByTime(2000)
    await flushPromises()
    expect(w.find('.modal-overlay').exists()).toBe(false)
  })

  test.failing('DEF-07: debe llamar a las rutas /auth/... del backend', async () => {
    const w = await abrirModal(componente)
    await enviarCorreo(w)
    expect(global.fetch.mock.calls[0][0]).toBe(`${API_URL}/auth/forgot-password`)
  })

  test.failing('DEF-08: debe enviar Correo y codigo (hoy envía "token")', async () => {
    const w = await abrirModal(componente)
    await enviarCorreo(w)
    await enviarClave(w)
    expect(JSON.parse(global.fetch.mock.calls.at(-1)[1].body)).toEqual({
      Correo: 'ana@gmail.com', codigo: '123456', nuevaContrasena: 'ClaveNueva2!'
    })
  })
})

test.failing('DEF-09: el modal de administrador no debe mostrar "Token generado: undefined"', async () => {
  const w = await abrirModal(LoginAdmin)
  await enviarCorreo(w)
  expect(w.text()).not.toContain('undefined')
})
