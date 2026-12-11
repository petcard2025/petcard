// Frontend - RF09: Perfil digital del cliente (ver y editar sus datos, y estadísticas)
import { mount, flushPromises, config } from '@vue/test-utils'
import Perfil from '@/components/usuario/perfil.vue'
import { perfilAPI, clientesAPI, mascotasAPI, citasAPI, vacunasAPI, notificacionesAPI } from '@/api'

const router = config.global.plugins[0]

const SESION = { ID_usuario: 7, Nombre: 'Ana Pérez', Rol: 'cliente' }
const DEL_SERVIDOR = { ID_usuario: 7, Nombre: 'Ana Pérez', Apellido: 'Pérez', Correo: 'ana@gmail.com', Telefono: '3001234567', Rol: 'cliente' }

const iniciarSesion = (usuario = SESION) => {
  localStorage.setItem('petcard_token', 'token_prueba')
  localStorage.setItem('petcard_usuario_actual', JSON.stringify(usuario))
}

const montar = async () => {
  const wrapper = mount(Perfil)
  await flushPromises()
  return wrapper
}

describe('Frontend - RF-09: Perfil digital', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.spyOn(console, 'error').mockImplementation(() => {})
    iniciarSesion()
    jest.spyOn(perfilAPI, 'obtener').mockResolvedValue(DEL_SERVIDOR)
    jest.spyOn(perfilAPI, 'guardar').mockImplementation(async (d) => ({ ...DEL_SERVIDOR, Nombre: `${d.nombre} ${d.apellido}`.trim(), Apellido: d.apellido, Correo: d.correo, Telefono: d.telefono }))
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([{ ID_mascota: 1 }, { ID_mascota: 2 }])
    jest.spyOn(citasAPI, 'obtener').mockResolvedValue([])
    jest.spyOn(vacunasAPI, 'obtenerPorMascota').mockResolvedValue([])
    jest.spyOn(notificacionesAPI, 'obtenerPorUsuario').mockResolvedValue([])
    jest.spyOn(router, 'push').mockImplementation(() => {})
    window.alert = jest.fn()
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-01: Debería mostrar los datos reales del usuario traídos del servidor', async () => {
    const wrapper = await montar()
    expect(perfilAPI.obtener).toHaveBeenCalled()
    expect(wrapper.vm.formData).toMatchObject({ nombre: 'Ana', apellido: 'Pérez', email: 'ana@gmail.com', telefono: '3001234567' })
    expect(wrapper.text()).toContain('Ana Pérez')
  })

  it('CP-02: Si el servidor no responde, debería mostrar los datos guardados en la sesión', async () => {
    perfilAPI.obtener.mockRejectedValue(new Error('sin conexión'))
    const wrapper = await montar()
    expect(wrapper.vm.formData.nombre).toBe('Ana')
    expect(wrapper.vm.formData.apellido).toBe('Pérez')
  })

  it('CP-03: Los campos están bloqueados hasta que el usuario pulsa Editar', async () => {
    const wrapper = await montar()
    expect(wrapper.vm.enEdicion).toBe(false)
    expect(wrapper.find('input[type="email"]').element.disabled).toBe(true)
    await wrapper.vm.toggleEdicion()
    expect(wrapper.vm.enEdicion).toBe(true)
    expect(wrapper.find('input[type="email"]').element.disabled).toBe(false)
  })

  it('CP-04: Debería guardar los cambios válidos, actualizar la sesión y salir del modo edición', async () => {
    const wrapper = await montar()
    await wrapper.vm.toggleEdicion()
    wrapper.vm.formData.telefono = '3109998888'
    wrapper.vm.formData.email = 'ana.nueva@gmail.com'
    await wrapper.vm.toggleEdicion()
    expect(perfilAPI.guardar).toHaveBeenCalledWith({ nombre: 'Ana', apellido: 'Pérez', correo: 'ana.nueva@gmail.com', telefono: '3109998888' })
    expect(JSON.parse(localStorage.getItem('petcard_usuario_actual')).Correo).toBe('ana.nueva@gmail.com')
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Perfil actualizado'))
    expect(wrapper.vm.enEdicion).toBe(false)
  })

  it.each([
    ['sin nombre', { nombre: '' }, 'Nombre y email son obligatorios'],
    ['sin correo', { email: '' }, 'Nombre y email son obligatorios'],
    ['con números en el nombre', { nombre: 'Ana2' }, 'solo puede tener letras'],
    ['con números en el apellido', { apellido: 'Pe3rez' }, 'solo puede tener letras'],
    ['con un teléfono de 9 números', { telefono: '300123456' }, 'exactamente 10 números'],
    ['con un correo sin dominio', { email: 'ana@gmail' }, 'Email no válido']
  ])('CP-05: No debería guardar un perfil %s', async (_caso, cambios, mensaje) => {
    const wrapper = await montar()
    await wrapper.vm.toggleEdicion()
    Object.assign(wrapper.vm.formData, cambios)
    await wrapper.vm.toggleEdicion()
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining(mensaje))
    expect(perfilAPI.guardar).not.toHaveBeenCalled()
    expect(wrapper.vm.enEdicion).toBe(true)
  })

  it('CP-06: Si el servidor rechaza el guardado (ej. correo en uso), debería avisar y seguir en edición', async () => {
    perfilAPI.guardar.mockRejectedValue(new Error('Ese correo ya está en uso'))
    const wrapper = await montar()
    await wrapper.vm.toggleEdicion()
    await wrapper.vm.toggleEdicion()
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Ese correo ya está en uso'))
    expect(wrapper.vm.enEdicion).toBe(true)
  })

  it('CP-07: Las estadísticas cuentan mascotas, citas programadas, vacunas al día y recordatorios sin leer', async () => {
    citasAPI.obtener.mockResolvedValue([
      { ID_cita: 1, ID_cliente: 1, Estado: 'Pendiente' },
      { ID_cita: 2, ID_cliente: 1, Estado: 'Confirmada' },
      { ID_cita: 3, ID_cliente: 1, Estado: 'Cancelada' },
      { ID_cita: 4, ID_cliente: 1, Estado: 'Completada' },
      { ID_cita: 5, ID_cliente: 99, Estado: 'Pendiente' }
    ])
    vacunasAPI.obtenerPorMascota.mockImplementation(async (id) =>
      id === 1 ? [{ Estado: 'Aplicada' }, { Estado: 'Pendiente' }] : [{ Estado: 'Completo' }, { Estado: 'Aplicada' }])
    notificacionesAPI.obtenerPorUsuario.mockResolvedValue([
      { ID_usuario: 7, Leida: 0 }, { ID_usuario: 7, Leida: 1 }, { ID_usuario: 7, Leida: 0 }
    ])
    const wrapper = await montar()
    expect(wrapper.vm.stats).toMatchObject({ mascotas: 2, citas: 2, vacunasTotal: 4, vacunasAlDia: 3, recordatorios: 2 })
    expect(wrapper.vm.vacunasPct).toBe(75)
  })

  it('CP-08: Sin vacunas registradas el porcentaje queda vacío (no 0%)', async () => {
    const wrapper = await montar()
    expect(wrapper.vm.vacunasPct).toBeNull()
  })

  it('CP-09: Sin sesión iniciada debería enviar al inicio de sesión', async () => {
    localStorage.clear()
    await montar()
    expect(router.push).toHaveBeenCalledWith('/login-usuario')
  })

  it('CP-10: Una cuenta de rol Admin se redirige a su panel', async () => {
    iniciarSesion({ ...SESION, Rol: 'Admin' })
    await montar()
    expect(router.push).toHaveBeenCalledWith('/admin-inicio')
  })
})
