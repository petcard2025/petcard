// Frontend - RF04: Catálogo de servicios e historial de citas
import { mount, flushPromises } from '@vue/test-utils'
import Servicios from '@/components/shared/servicios.vue'
import Citas from '@/components/usuario/citas.vue'
import { clientesAPI, mascotasAPI, citasAPI } from '@/api'

describe('Frontend - RF-04: Catálogo de servicios', () => {
  it('CP-01: Debería mostrar el catálogo de servicios disponibles', () => {
    const wrapper = mount(Servicios)
    const nombres = wrapper.findAll('.servicio-card h3').map(h => h.text())
    expect(nombres).toEqual(expect.arrayContaining(['Consultas Generales']))
    expect(wrapper.findAll('.servicio-card')).toHaveLength(5)
  })

  it('CP-02: Cada servicio tiene su botón "Agendar Cita" con el servicio preseleccionado', () => {
    const wrapper = mount(Servicios)
    const botones = wrapper.findAll('[data-servicio]')
    expect(botones).toHaveLength(5)
    expect(botones.map(b => b.attributes('data-servicio'))).toEqual(
      ['Consulta General', 'Vacunación', 'Cirugías', 'Desparasitación', 'Odontología']
    )
    botones.forEach(b => expect(b.text()).toBe('Agendar Cita'))
  })
})

describe('Frontend - RF-04: Historial de citas del cliente', () => {
  const HISTORIAL = [
    { ID_cita: 10, ID_cliente: 1, Nombre_mascota: 'Luna', Nombre_servicio: 'Control', Fecha: '2026-10-02', Hora: '09:00', Estado: 'Completada' },
    { ID_cita: 11, ID_cliente: 1, Nombre_mascota: 'Luna', Nombre_servicio: 'Baño', Fecha: '2026-11-01', Hora: '10:00', Estado: 'Pendiente' },
    { ID_cita: 12, ID_cliente: 1, Nombre_mascota: 'Luna', Nombre_servicio: 'Vacunación', Fecha: '2026-12-30', Hora: '10:00', Estado: 'Confirmada' }
  ]

  const montar = async () => {
    const wrapper = mount(Citas, { global: { stubs: { teleport: true } } })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-25T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([{ ID_mascota: 2, Nombre: 'Luna' }])
    jest.spyOn(citasAPI, 'obtener').mockResolvedValue(HISTORIAL)
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-03: Por defecto muestra solo las citas vigentes (de hoy en adelante)', async () => {
    const wrapper = await montar()
    expect(wrapper.vm.citasVisiblesPorDefecto.map(c => c.ID_cita)).toEqual([12])
  })

  it('CP-04: "Ver todas" muestra el historial completo, de la más reciente a la más antigua', async () => {
    const wrapper = await montar()
    const boton = wrapper.find('.ver-todas-btn')
    expect(boton.text()).toContain('Ver todas (3)')
    await boton.trigger('click')
    expect(wrapper.findAll('.cita-item-card')).toHaveLength(3)
    expect(wrapper.vm.citasOrdenadas.map(c => c.ID_cita)).toEqual([12, 11, 10])
  })

  it('CP-05: Una cita pendiente cuya fecha ya pasó se muestra como "Vencida"', async () => {
    const wrapper = await montar()
    const vencida = HISTORIAL.find(c => c.ID_cita === 11)
    expect(wrapper.vm.estadoLabel(wrapper.vm.estadoVisible(vencida))).toBe('⌛ Vencida')
    const completada = HISTORIAL.find(c => c.ID_cita === 10)
    expect(wrapper.vm.estadoLabel(wrapper.vm.estadoVisible(completada))).toBe('☑️ Completada')
  })
})
