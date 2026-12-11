// Frontend - RF11: Inicio de sesión de administrador
// Solo administradores y veterinarios entran al panel; cada rol va a su panel.
import { mount } from '@vue/test-utils'
import LoginAdmin from '@/components/admin/login-admin.vue'
import { loginAPI } from '@/api'

const respuesta = (Rol, Nombre = 'Luis') => ({ message: 'Login exitoso', token: 'token_prueba', usuario: { ID_usuario: 7, Nombre, Rol } })

const iniciar = async (correo = 'luis@petcard.com', contrasena = 'Clave1234') => {
  const wrapper = mount(LoginAdmin)
  Object.assign(wrapper.vm.formData, { correo, contrasena })
  await wrapper.vm.handleLogin()
  return wrapper
}

describe('Frontend - RF-11: Inicio de sesión de administrador', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.spyOn(loginAPI, 'loginAdmin')
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-01: Debería pedir el correo y la contraseña antes de llamar a la API', async () => {
    let wrapper = await iniciar('', 'Clave1234')
    expect(wrapper.vm.errorMessage).toBe('Por favor ingresa tu correo electrónico.')
    wrapper = await iniciar('luis@petcard.com', '')
    expect(wrapper.vm.errorMessage).toBe('Por favor ingresa tu contraseña.')
    expect(loginAPI.loginAdmin).not.toHaveBeenCalled()
  })

  it('CP-02: Un administrador entra a su panel y se guarda su sesión', async () => {
    loginAPI.loginAdmin.mockResolvedValue(respuesta('administrador'))
    const wrapper = await iniciar()
    expect(loginAPI.loginAdmin).toHaveBeenCalledWith('luis@petcard.com', 'Clave1234')
    expect(JSON.parse(localStorage.getItem('petcard_admin_actual')).Rol).toBe('administrador')
    expect(wrapper.vm.successMessage).toMatch(/Bienvenido Admin Luis/)
  })

  it('CP-03: Un veterinario entra a su propio panel', async () => {
    loginAPI.loginAdmin.mockResolvedValue(respuesta('veterinario', 'Ana'))
    const wrapper = await iniciar()
    expect(wrapper.vm.successMessage).toMatch(/Bienvenido Dr\. Ana/)
  })

  it('CP-04: Una cuenta de cliente NO puede entrar al panel', async () => {
    loginAPI.loginAdmin.mockResolvedValue(respuesta('cliente'))
    const wrapper = await iniciar()
    expect(wrapper.vm.errorMessage).toBe('Esta cuenta no tiene permisos de acceso al panel.')
    expect(localStorage.getItem('petcard_admin_actual')).toBeNull()
    expect(wrapper.vm.successMessage).toBe('')
  })

  it('CP-05: Con credenciales incorrectas debería mostrar el error del servidor', async () => {
    loginAPI.loginAdmin.mockRejectedValue(new Error('Correo o contraseña incorrectos'))
    const wrapper = await iniciar()
    expect(wrapper.vm.errorMessage).toBe('Correo o contraseña incorrectos')
    expect(localStorage.getItem('petcard_admin_actual')).toBeNull()
  })

  it('CP-06: "Recordarme" guarda al administrador para la próxima vez', async () => {
    loginAPI.loginAdmin.mockResolvedValue(respuesta('administrador'))
    const wrapper = mount(LoginAdmin)
    Object.assign(wrapper.vm.formData, { correo: 'luis@petcard.com', contrasena: 'Clave1234', recordar: true })
    await wrapper.vm.handleLogin()
    expect(localStorage.getItem('petcard_admin_recordado')).not.toBeNull()
  })
})
