// Frontend - RF07: Notificaciones (consultar y marcar como leídas)
import { mount, flushPromises } from '@vue/test-utils'
import Notificaciones from '@/components/usuario/notificaciones.vue'
import { notificacionesAPI } from '@/api'

const NOTIFS = [
  { ID_notificacion: 1, ID_usuario: 5, Mensaje: 'Cita agendada para Luna el 2026-12-30', Tipo: 'cita', Leida: 0, Fecha: '2026-11-25T14:00:00Z' },
  { ID_notificacion: 2, ID_usuario: 5, Mensaje: 'Vacuna "Rabia" aplicada para Luna', Tipo: 'vacuna', Leida: 1, Fecha: '2026-11-24T14:00:00Z' },
  { ID_notificacion: 3, ID_usuario: 5, Mensaje: 'Vacuna "Triple" programada para Luna', Tipo: 'vacuna', Leida: 0, Fecha: '2026-11-23T14:00:00Z' },
  { ID_notificacion: 9, ID_usuario: 8, Mensaje: 'Cita de otro usuario', Tipo: 'cita', Leida: 0, Fecha: '2026-11-25T14:00:00Z' }
]

const montar = async () => {
  const wrapper = mount(Notificaciones)
  await flushPromises()
  return wrapper
}

describe('Frontend - RF-07: Notificaciones', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-25T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
    jest.spyOn(notificacionesAPI, 'obtenerPorUsuario').mockResolvedValue(NOTIFS.map(n => ({ ...n })))
    jest.spyOn(notificacionesAPI, 'marcarComoLeida')
    jest.spyOn(notificacionesAPI, 'marcarMultiplesComoLeidas')
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-01: Debería consultar las notificaciones del usuario que inició sesión', async () => {
    await montar()
    expect(notificacionesAPI.obtenerPorUsuario).toHaveBeenCalledWith(5)
  })

  it('CP-02: Debería mostrar solo las notificaciones de ese usuario', async () => {
    const wrapper = await montar()
    expect(wrapper.vm.notificacionesMapeadas.map(n => n.ID_notificacion)).toEqual([1, 2, 3])
    expect(wrapper.text()).not.toContain('Cita de otro usuario')
  })

  it('CP-03: Debería contar las que no se han leído', async () => {
    const wrapper = await montar()
    expect(wrapper.vm.noLeidas).toBe(2)
  })

  it('CP-04: Debería filtrar por categoría (citas / vacunas)', async () => {
    const wrapper = await montar()
    wrapper.vm.categoriaActiva = 'vacuna'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.notificacionesFiltradas.map(n => n.ID_notificacion)).toEqual([2, 3])
    wrapper.vm.categoriaActiva = 'cita'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.notificacionesFiltradas.map(n => n.ID_notificacion)).toEqual([1])
  })

  it('CP-05: Marcar una como leída llama a la API y baja el contador', async () => {
    const wrapper = await montar()
    const primera = wrapper.vm.notificacionesMapeadas.find(n => n.ID_notificacion === 1)
    await wrapper.vm.marcarLeida(primera)
    expect(notificacionesAPI.marcarComoLeida).toHaveBeenCalledWith(1)
    expect(wrapper.vm.noLeidas).toBe(1)
  })

  it('CP-06: Una notificación ya leída no se vuelve a marcar', async () => {
    const wrapper = await montar()
    const leida = wrapper.vm.notificacionesMapeadas.find(n => n.ID_notificacion === 2)
    await wrapper.vm.marcarLeida(leida)
    expect(notificacionesAPI.marcarComoLeida).not.toHaveBeenCalled()
  })

  it('CP-07: "Marcar todas como leídas" envía solo las no leídas', async () => {
    const wrapper = await montar()
    await wrapper.vm.marcarTodasLeidas()
    expect(notificacionesAPI.marcarMultiplesComoLeidas).toHaveBeenCalledWith([1, 3])
    expect(wrapper.vm.noLeidas).toBe(0)
  })
})
