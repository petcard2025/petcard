// Pruebas de frontend de Diego - RF10: Registro de administrador
// El formulario pide nombre, correo, usuario y contraseña, y solo funciona con una sesión de administrador.
import { mount } from '@vue/test-utils'
import RegistroAdmin from '@/components/admin/registro-admin.vue'
import { administradoresAPI } from '@/api'

const llenar = async (wrapper, datos = {}) => {
  const d = { nombre: 'Admin de Prueba', correo: 'admin@petcard.co', usuario: 'admin.prueba', telefono: '3001234567', contrasena: 'secreto-123', confirm: 'secreto-123', terminos: true, ...datos }
  Object.assign(wrapper.vm.formData, d)
  await wrapper.vm.$nextTick()
}

describe('Frontend - RF-10: Registro de administrador', () => {
  beforeEach(() => {
    jest.spyOn(administradoresAPI, 'crear')
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
  })

  it('CP-01: Debería renderizar los campos de nombre, correo, usuario y contraseña', () => {
    const wrapper = mount(RegistroAdmin)
    const etiquetas = wrapper.findAll('label').map(l => l.text())
    expect(etiquetas).toEqual(expect.arrayContaining(['Nombre Completo', 'Correo', 'Usuario', 'Contraseña']))
    expect(wrapper.find('input[type="email"]').exists()).toBe(true)
    expect(wrapper.find('input[type="password"]').exists()).toBe(true)
  })

  it('CP-02: Debería mostrar errores si se envía vacío (y no llamar a la API)', async () => {
    const wrapper = mount(RegistroAdmin)
    await wrapper.vm.handleRegistro()
    expect(wrapper.vm.errors.nombre).toBe('El nombre es obligatorio.')
    expect(wrapper.vm.errors.usuario).toBe('El usuario es obligatorio.')
    expect(administradoresAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-03: Debería exigir una contraseña de al menos 8 caracteres', async () => {
    const wrapper = mount(RegistroAdmin)
    await llenar(wrapper, { contrasena: '1234567', confirm: '1234567' })
    await wrapper.vm.handleRegistro()
    expect(wrapper.vm.errors.contrasena).toBe('La contraseña debe tener al menos 8 caracteres.')
    expect(administradoresAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-04: Sin sesión de administrador no debería intentar crear la cuenta', async () => {
    const wrapper = mount(RegistroAdmin)
    await llenar(wrapper)
    await wrapper.vm.handleRegistro()
    expect(wrapper.vm.errors.general).toMatch(/iniciar sesión como administrador/)
    expect(administradoresAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-05: Con sesión de administrador debería crear la cuenta con POST /administradores (sin enviar el rol)', async () => {
    localStorage.setItem('petcard_token', 'token_admin')
    const wrapper = mount(RegistroAdmin)
    await llenar(wrapper)
    await wrapper.vm.handleRegistro()
    expect(administradoresAPI.crear).toHaveBeenCalledTimes(1)
    const enviado = administradoresAPI.crear.mock.calls[0][0]
    expect(enviado).toMatchObject({ Nombre: 'Admin de Prueba', Correo: 'admin@petcard.co', Usuario: 'admin.prueba', Contrasena: 'secreto-123' })
    expect(enviado).not.toHaveProperty('Rol')
    expect(wrapper.vm.successMessage).toMatch(/creada exitosamente/)
  })
})
