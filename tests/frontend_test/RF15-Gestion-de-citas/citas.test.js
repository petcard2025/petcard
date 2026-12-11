// Pruebas de frontend de Diego - RF15: Gestión de citas según el rol (vista del cliente)
// El cliente solo ve sus propias citas y solo puede cancelar las pendientes/confirmadas.
import { mount, flushPromises } from '@vue/test-utils'
import Citas from '@/components/usuario/citas.vue'
import { clientesAPI, mascotasAPI, citasAPI } from '@/api'

const CITAS = [
  { ID_cita: 44, ID_cliente: 1, ID_mascota: 2, Nombre_mascota: 'Luna', Nombre_servicio: 'Vacunación', Fecha: '2026-12-30', Hora: '10:00', Estado: 'Pendiente' },
  { ID_cita: 45, ID_cliente: 1, ID_mascota: 2, Nombre_mascota: 'Luna', Nombre_servicio: 'Control', Fecha: '2026-12-29', Hora: '11:00', Estado: 'Completada' },
  { ID_cita: 90, ID_cliente: 7, ID_mascota: 9, Nombre_mascota: 'Rocky', Nombre_servicio: 'Baño', Fecha: '2026-12-30', Hora: '09:00', Estado: 'Pendiente' }
]

const montar = async () => {
  const wrapper = mount(Citas, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

describe('Frontend - RF-15: Gestión de citas del cliente', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-25T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([{ ID_mascota: 2, Nombre: 'Luna', Especie: 'Gato' }])
    jest.spyOn(citasAPI, 'obtener').mockResolvedValue(CITAS)
    jest.spyOn(citasAPI, 'actualizarParcial')
    jest.spyOn(citasAPI, 'eliminar')
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-01: Debería mostrar solo las citas del cliente que inició sesión', async () => {
    const wrapper = await montar()
    expect(wrapper.vm.citas.map(c => c.ID_cita)).toEqual([44, 45])
    expect(wrapper.text()).not.toContain('Rocky')
  })

  it('CP-02: Solo las citas pendientes o confirmadas tienen el botón "Cancelar cita"', async () => {
    const wrapper = await montar()
    wrapper.vm.showAllCitas = true
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('.btn-cancelar-cita')).toHaveLength(1)
  })

  it('CP-03: Al cancelar, debería marcar la cita como "Cancelada" (PATCH), no borrarla', async () => {
    const wrapper = await montar()
    await wrapper.find('.btn-cancelar-cita').trigger('click')
    await wrapper.find('.btn-cancelar-confirm').trigger('click')
    await flushPromises()
    expect(citasAPI.actualizarParcial).toHaveBeenCalledWith(44, { Estado: 'Cancelada' })
    expect(citasAPI.eliminar).not.toHaveBeenCalled()
  })

  it('CP-04: Si elige "No, mantenerla", no se cancela nada', async () => {
    const wrapper = await montar()
    await wrapper.find('.btn-cancelar-cita').trigger('click')
    await wrapper.find('.vac-btn-cancel').trigger('click')
    expect(citasAPI.actualizarParcial).not.toHaveBeenCalled()
  })
})
