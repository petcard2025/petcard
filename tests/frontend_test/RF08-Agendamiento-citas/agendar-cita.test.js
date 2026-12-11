// Frontend - RF08: Agendamiento de citas
// El cliente elige mascota, servicio, veterinario, fecha y hora; solo se ofrecen las horas libres.
import { mount, flushPromises } from '@vue/test-utils'
import Citas from '@/components/usuario/citas.vue'
import { clientesAPI, mascotasAPI, serviciosAPI, veterinariosAPI, citasAPI } from '@/api'

const montar = async () => {
  const wrapper = mount(Citas, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

// Llena el formulario completo (fecha futura y hora de atención válida, en el formato de la vista: '10:00 AM')
const llenar = async (wrapper, cambios = {}) => {
  Object.assign(wrapper.vm.form, { mascota: 2, servicio: 3, veterinario: 6, fecha: '2026-12-01', hora: '', notas: 'Cojea', ...cambios })
  await flushPromises()
  if (cambios.hora === undefined) wrapper.vm.form.hora = '10:00 AM'
}

describe('Frontend - RF-08: Agendamiento de citas', () => {
  beforeEach(() => {
    // "hoy" = 25/11/2026, 10:00 a. m. en Colombia
    jest.useFakeTimers({ now: new Date('2026-11-25T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([{ ID_mascota: 2, Nombre: 'Luna', Especie: 'Gato' }])
    jest.spyOn(serviciosAPI, 'obtener')
    jest.spyOn(veterinariosAPI, 'obtener')
    jest.spyOn(citasAPI, 'obtener').mockResolvedValue([])
    jest.spyOn(citasAPI, 'crear')
    // Disponibilidad: el veterinario ya tiene ocupadas las 9:00
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ horasOcupadas: ['09:00'] }) })
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
    delete global.fetch
  })

  it('CP-01: Debería cargar las mascotas del cliente, los servicios y los veterinarios', async () => {
    const wrapper = await montar()
    expect(mascotasAPI.obtenerPorCliente).toHaveBeenCalledWith(1)
    expect(serviciosAPI.obtener).toHaveBeenCalled()
    expect(veterinariosAPI.obtener).toHaveBeenCalled()
    expect(wrapper.vm.mascotas.map(m => m.Nombre)).toEqual(['Luna'])
  })

  it('CP-02: Debería consultar la disponibilidad y bloquear las horas ocupadas', async () => {
    const wrapper = await montar()
    Object.assign(wrapper.vm.form, { veterinario: 6, fecha: '2026-12-01' })
    await flushPromises()
    expect(global.fetch.mock.calls.at(-1)[0]).toMatch(/\/citas\/horas-ocupadas\?ID_veterinario=6&Fecha=2026-12-01$/)
    const nueve = wrapper.vm.horasDisponibles.find(h => h.hora === '09:00 AM')
    const diez = wrapper.vm.horasDisponibles.find(h => h.hora === '10:00 AM')
    expect(nueve.disponible).toBe(false)
    expect(diez.disponible).toBe(true)
  })

  it('CP-03: Si no se puede consultar la disponibilidad, no ofrece ninguna hora', async () => {
    global.fetch.mockRejectedValue(new Error('sin conexión'))
    const wrapper = await montar()
    Object.assign(wrapper.vm.form, { veterinario: 6, fecha: '2026-12-01' })
    await flushPromises()
    expect(wrapper.vm.errorHoras).toBe(true)
    expect(wrapper.vm.horasDisponibles.every(h => !h.disponible)).toBe(true)
  })

  it.each([
    ['mascota', 'Selecciona una mascota.'],
    ['servicio', 'Selecciona un servicio.'],
    ['veterinario', 'Selecciona un veterinario.'],
    ['fecha', 'Selecciona una fecha.']
  ])('CP-04: Sin %s no debería agendar', async (campo, mensaje) => {
    const wrapper = await montar()
    await llenar(wrapper)
    wrapper.vm.form[campo] = ''
    await wrapper.vm.agendarCita()
    expect(wrapper.vm.errorMessage).toBe(mensaje)
    expect(citasAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-05: Sin hora debería pedir que se elija un horario', async () => {
    const wrapper = await montar()
    await llenar(wrapper, { hora: '' })
    await wrapper.vm.agendarCita()
    expect(wrapper.vm.errorMessage).toMatch(/Falta seleccionar la hora/)
    expect(citasAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-06: No debería permitir una fecha pasada', async () => {
    const wrapper = await montar()
    await llenar(wrapper, { fecha: '2026-11-20' })
    await wrapper.vm.agendarCita()
    expect(wrapper.vm.errorMessage).toMatch(/fecha pasada/)
    expect(citasAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-07: Con todo completo debería crear la cita y mostrar la confirmación', async () => {
    const wrapper = await montar()
    await llenar(wrapper)
    await wrapper.vm.agendarCita()
    expect(citasAPI.crear).toHaveBeenCalledWith(expect.objectContaining({
      ID_cliente: 1, ID_mascota: 2, ID_servicio: 3, ID_veterinario: 6, Fecha: '2026-12-01', Hora: '10:00 AM', Observaciones: 'Cojea'
    }))
    expect(wrapper.vm.showSuccess).toBe(true)
    expect(wrapper.vm.citaCreada).toMatchObject({ mascota: 'Luna', fecha: '2026-12-01', hora: '10:00 AM' })
  })

  it('CP-08: Si otra persona tomó el horario, avisa y limpia la hora', async () => {
    citasAPI.crear.mockRejectedValue(new Error('El veterinario ya tiene una cita agendada en esa fecha y hora.'))
    const wrapper = await montar()
    await llenar(wrapper)
    await wrapper.vm.agendarCita()
    expect(wrapper.vm.errorMessage).toBe('Ese horario acaba de ocuparse. Elige otro horario disponible.')
    expect(wrapper.vm.form.hora).toBe('')
  })
})
