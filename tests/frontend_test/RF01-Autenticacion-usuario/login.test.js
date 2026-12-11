// Frontend - RF01: Autenticación de usuario (inicio de sesión y recuperación de contraseña)
import { mount } from '@vue/test-utils'
import LoginUsuario from '@/components/usuario/login-usuario.vue'
import { loginAPI } from '@/api'

describe('Frontend - RF-01: Inicio de sesión del usuario', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(loginAPI, 'loginUsuario')
    global.fetch = jest.fn()
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
    delete global.fetch
  })

  it('CP-01: Debería renderizar los campos de correo y contraseña', () => {
    const wrapper = mount(LoginUsuario)
    expect(wrapper.find('input[type="email"]').exists()).toBe(true)
    expect(wrapper.find('input[type="password"], input[type="text"]').exists()).toBe(true)
  })

  it('CP-02: Con campos vacíos debería mostrar un error y no llamar a la API', async () => {
    const wrapper = mount(LoginUsuario)
    await wrapper.vm.handleLogin()
    expect(wrapper.vm.errorMessage).toBe('Por favor completa todos los campos.')
    expect(loginAPI.loginUsuario).not.toHaveBeenCalled()
  })

  it('CP-03: Con credenciales correctas debería guardar la sesión y dar la bienvenida', async () => {
    const wrapper = mount(LoginUsuario)
    Object.assign(wrapper.vm.formData, { correo: '  ana@gmail.com ', contrasena: 'Clave123!' })
    await wrapper.vm.handleLogin()
    expect(loginAPI.loginUsuario).toHaveBeenCalledWith('ana@gmail.com', 'Clave123!')
    expect(JSON.parse(localStorage.getItem('petcard_usuario_actual')).Nombre).toBe('Ana')
    expect(localStorage.getItem('petcard_token')).toBe('token_prueba')
    expect(wrapper.vm.successMessage).toBe('¡Bienvenido/a, Ana!')
  })

  it('CP-04: Con credenciales incorrectas debería mostrar el error y no guardar sesión', async () => {
    loginAPI.loginUsuario.mockRejectedValue(new Error('Correo o contraseña incorrectos'))
    const wrapper = mount(LoginUsuario)
    Object.assign(wrapper.vm.formData, { correo: 'ana@gmail.com', contrasena: 'mala' })
    await wrapper.vm.handleLogin()
    expect(wrapper.vm.errorMessage).toBe('Correo o contraseña incorrectos')
    expect(localStorage.getItem('petcard_usuario_actual')).toBeNull()
    expect(wrapper.vm.isLoading).toBe(false)
  })

  it('CP-05: Un veterinario que inicia sesión debería ir a su panel', async () => {
    loginAPI.loginUsuario.mockResolvedValue({ message: 'Login exitoso', token: 't', usuario: { Nombre: 'Ana', Rol: 'veterinario' } })
    const wrapper = mount(LoginUsuario)
    Object.assign(wrapper.vm.formData, { correo: 'vet@petcard.com', contrasena: 'Clave123!' })
    await wrapper.vm.handleLogin()
    expect(wrapper.vm.successMessage).toMatch(/Bienvenido Dr\. Ana/)
  })
})

describe('Frontend - RF-01: Recuperación de contraseña', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {})
    global.fetch = jest.fn()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    delete global.fetch
  })

  it('CP-06: Sin correo debería pedirlo y no enviar la solicitud', async () => {
    const wrapper = mount(LoginUsuario)
    wrapper.vm.openForgotModal()
    await wrapper.vm.requestReset()
    expect(wrapper.vm.message).toBe('Ingresa tu correo electrónico')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('CP-07: Con correo debería enviar la solicitud y pasar al paso de nueva contraseña', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ message: 'ok' }) })
    const wrapper = mount(LoginUsuario)
    wrapper.vm.openForgotModal()
    wrapper.vm.forgotEmail = 'ana@gmail.com'
    await wrapper.vm.requestReset()
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/forgot-password$/)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ Correo: 'ana@gmail.com' })
    expect(wrapper.vm.modalStep).toBe('reset')
  })

  it('CP-08: Las contraseñas nuevas deben coincidir', async () => {
    const wrapper = mount(LoginUsuario)
    Object.assign(wrapper.vm, { resetToken: 'abc', newPassword: 'Clave123!', confirmPassword: 'Otra123!' })
    await wrapper.vm.resetPassword()
    expect(wrapper.vm.message).toBe('Las contraseñas no coinciden')
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
