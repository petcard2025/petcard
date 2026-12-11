// Frontend - RF14: Gestión de mascotas (registrar, consultar, editar y eliminar)
import { mount, flushPromises } from '@vue/test-utils'
import MisMascotas from '@/components/usuario/mis-mascotas.vue'
import { clientesAPI, mascotasAPI } from '@/api'

const LUNA = { ID_mascota: 2, ID_cliente: 1, Nombre: 'Luna', Especie: 'Gato', Raza: 'Siamés', Sexo: 'Hembra', Peso: 4, Fecha_nacimiento: '2022-05-10' }
const VALIDA = { Nombre: 'Firulais', Especie: 'Perro', Raza: 'Beagle', Sexo: 'Macho', Fecha_nacimiento: '2023-01-15', Peso: '12' }

const montar = async () => {
  const wrapper = mount(MisMascotas, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

// Abre el formulario de "nueva mascota" y lo llena
const llenarNueva = async (wrapper, cambios = {}) => {
  wrapper.vm.openAddForm()
  Object.assign(wrapper.vm.formData, { ...VALIDA, ...cambios })
  await wrapper.vm.$nextTick()
}

describe('Frontend - RF-14: Gestión de mascotas', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-25T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([LUNA])
    jest.spyOn(mascotasAPI, 'crear')
    jest.spyOn(mascotasAPI, 'actualizar')
    jest.spyOn(mascotasAPI, 'eliminar')
    window.alert = jest.fn()
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-01: Debería listar las mascotas del cliente que inició sesión', async () => {
    const wrapper = await montar()
    expect(mascotasAPI.obtenerPorCliente).toHaveBeenCalledWith(1)
    expect(wrapper.vm.pets.map(p => p.Nombre)).toEqual(['Luna'])
    expect(wrapper.text()).toContain('Luna')
  })

  it('CP-02: Debería registrar una mascota válida asociada al cliente', async () => {
    const wrapper = await montar()
    await llenarNueva(wrapper)
    await wrapper.vm.savePet()
    expect(mascotasAPI.crear).toHaveBeenCalledWith(expect.objectContaining({ ID_cliente: 1, Nombre: 'Firulais', Especie: 'Perro', Raza: 'Beagle', Sexo: 'Macho' }))
    expect(wrapper.vm.showForm).toBe(false)
  })

  it.each([
    ['sin nombre', { Nombre: '' }, 'Nombre', 'El nombre es obligatorio.'],
    ['nombre de una letra', { Nombre: 'A' }, 'Nombre', 'El nombre debe tener al menos 2 letras.'],
    ['nombre con números', { Nombre: 'Rex123' }, 'Nombre', 'Solo se permiten letras.'],
    ['especie fuera de la lista', { Especie: 'Dinosaurio' }, 'Especie', 'Selecciona una especie de la lista.'],
    ['raza que no es de esa especie', { Raza: 'Siamés' }, 'Raza', 'Selecciona una raza de la lista.'],
    ['peso mayor a 90 kg', { Peso: '95' }, 'Peso', 'El peso máximo es 90 kg.'],
    ['peso negativo', { Peso: '-3' }, 'Peso', 'Ingresa un peso válido.'],
    ['fecha de nacimiento futura', { Fecha_nacimiento: '2027-01-01' }, 'Fecha_nacimiento', 'La fecha de nacimiento no puede ser futura.']
  ])('CP-03: No debería guardar una mascota con %s', async (_caso, cambios, campo, mensaje) => {
    const wrapper = await montar()
    await llenarNueva(wrapper, cambios)
    await wrapper.vm.savePet()
    expect(wrapper.vm.errores[campo]).toBe(mensaje)
    expect(mascotasAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-04: Al editar debería actualizar la mascota existente (no crear otra)', async () => {
    const wrapper = await montar()
    wrapper.vm.openEditForm(LUNA)
    wrapper.vm.formData.Peso = '5'
    await wrapper.vm.savePet()
    expect(mascotasAPI.actualizar).toHaveBeenCalledWith(2, expect.objectContaining({ Nombre: 'Luna', Peso: '5' }))
    expect(mascotasAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-05: Debería eliminar una mascota solo si el usuario confirma', async () => {
    const wrapper = await montar()
    window.confirm = jest.fn(() => false)
    await wrapper.vm.deletePet(2)
    expect(mascotasAPI.eliminar).not.toHaveBeenCalled()

    window.confirm = jest.fn(() => true)
    await wrapper.vm.deletePet(2)
    expect(mascotasAPI.eliminar).toHaveBeenCalledWith(2)
  })
})
