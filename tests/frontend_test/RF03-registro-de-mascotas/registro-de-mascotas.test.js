// Frontend - RF03: Registro de mascotas (formulario "Nueva mascota" del cliente)
import { mount, flushPromises } from '@vue/test-utils'
import MisMascotas from '@/components/usuario/mis-mascotas.vue'
import { clientesAPI, mascotasAPI } from '@/api'

const VALIDA = { Nombre: 'Firulais', Especie: 'Perro', Raza: 'Beagle', Sexo: 'Macho', Fecha_nacimiento: '2023-01-15', Peso: '12' }

const iniciarSesion = () => {
  localStorage.setItem('petcard_token', 'token_prueba')
  localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
}

const montar = async () => {
  const wrapper = mount(MisMascotas, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

const llenar = async (wrapper, cambios = {}) => {
  wrapper.vm.openAddForm()
  Object.assign(wrapper.vm.formData, { ...VALIDA, ...cambios })
  await wrapper.vm.$nextTick()
}

describe('Frontend - RF-03: Registro de mascotas', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-25T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.spyOn(console, 'error').mockImplementation(() => {})
    iniciarSesion()
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(clientesAPI, 'crear').mockResolvedValue({ ID_cliente: 9 })
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([])
    jest.spyOn(mascotasAPI, 'crear').mockResolvedValue({ ID_mascota: 10 })
    window.alert = jest.fn()
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('CP-01: El formulario de nueva mascota se abre vacío, con sexo Macho por defecto y sin errores', async () => {
    const wrapper = await montar()
    wrapper.vm.openAddForm()
    expect(wrapper.vm.showForm).toBe(true)
    expect(wrapper.vm.isEditing).toBe(false)
    expect(wrapper.vm.formData).toMatchObject({ Nombre: '', Especie: '', Raza: '', Sexo: 'Macho', Peso: '' })
    expect(Object.values(wrapper.vm.errores).every(e => e === '')).toBe(true)
  })

  it('CP-02: Debería registrar una mascota válida asociada al cliente y recargar la lista', async () => {
    const wrapper = await montar()
    await llenar(wrapper)
    await wrapper.vm.savePet()
    expect(mascotasAPI.crear).toHaveBeenCalledTimes(1)
    expect(mascotasAPI.crear).toHaveBeenCalledWith(expect.objectContaining({ ID_cliente: 1, Nombre: 'Firulais', Especie: 'Perro', Raza: 'Beagle', Sexo: 'Macho' }))
    expect(wrapper.vm.showForm).toBe(false)
    // 1 carga al entrar + 1 recarga después de guardar
    expect(mascotasAPI.obtenerPorCliente).toHaveBeenCalledTimes(2)
  })

  it('CP-03: Debería quitar los espacios sobrantes del nombre antes de enviarlo', async () => {
    const wrapper = await montar()
    await llenar(wrapper, { Nombre: '  Luna  ' })
    await wrapper.vm.savePet()
    expect(mascotasAPI.crear).toHaveBeenCalledWith(expect.objectContaining({ Nombre: 'Luna' }))
  })

  it.each([
    ['sin nombre', { Nombre: '' }, 'Nombre', 'El nombre es obligatorio.'],
    ['sin especie', { Especie: '', Raza: '' }, 'Especie', 'Selecciona una especie de la lista.'],
    ['sin raza', { Raza: '' }, 'Raza', 'Selecciona una raza de la lista.'],
    ['con un sexo que no es Macho ni Hembra', { Sexo: 'Otro' }, 'Sexo', 'Selecciona macho o hembra.']
  ])('CP-04: No debería registrar una mascota %s', async (_caso, cambios, campo, mensaje) => {
    const wrapper = await montar()
    await llenar(wrapper, cambios)
    await wrapper.vm.savePet()
    expect(wrapper.vm.errores[campo]).toBe(mensaje)
    expect(mascotasAPI.crear).not.toHaveBeenCalled()
    expect(wrapper.vm.showForm).toBe(true)
  })

  it('CP-05: El peso y la fecha de nacimiento son opcionales', async () => {
    const wrapper = await montar()
    await llenar(wrapper, { Peso: '', Fecha_nacimiento: '' })
    await wrapper.vm.savePet()
    expect(mascotasAPI.crear).toHaveBeenCalledTimes(1)
  })

  it('CP-06: Al cambiar de especie se borra la raza que no le corresponde', async () => {
    const wrapper = await montar()
    await llenar(wrapper)
    wrapper.vm.formData.Especie = 'Gato'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.formData.Raza).toBe('')
  })

  it('CP-07: Si el usuario aún no tiene fila de cliente, debería crearla antes de registrar la mascota', async () => {
    clientesAPI.obtenerPorUsuario.mockResolvedValue([])
    const wrapper = await montar()
    await llenar(wrapper)
    await wrapper.vm.savePet()
    expect(clientesAPI.crear).toHaveBeenCalledWith({ Direccion: '', ID_usuario: 5 })
    expect(mascotasAPI.crear).toHaveBeenCalledWith(expect.objectContaining({ ID_cliente: 9 }))
  })

  it('CP-08: Si el servidor rechaza el registro, debería avisar y dejar el formulario abierto', async () => {
    mascotasAPI.crear.mockRejectedValue(new Error('Error al guardar'))
    const wrapper = await montar()
    await llenar(wrapper)
    await wrapper.vm.savePet()
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Error al guardar'))
    expect(wrapper.vm.showForm).toBe(true)
  })

  it('CP-09: Sin sesión iniciada no debería consultar ni registrar nada', async () => {
    localStorage.clear()
    const wrapper = await montar()
    expect(wrapper.vm.errorMessage).toBe('Por favor inicia sesión para ver tus mascotas.')
    expect(clientesAPI.obtenerPorUsuario).not.toHaveBeenCalled()
    expect(mascotasAPI.crear).not.toHaveBeenCalled()
  })

  it('CP-10: Al abrir "Nueva mascota" después de editar otra, no arrastra sus datos', async () => {
    const wrapper = await montar()
    wrapper.vm.openEditForm({ ID_mascota: 2, Nombre: 'Luna', Especie: 'Gato', Raza: 'Siamés', Sexo: 'Hembra', Peso: 4 })
    wrapper.vm.openAddForm()
    expect(wrapper.vm.isEditing).toBe(false)
    expect(wrapper.vm.editingId).toBeNull()
    expect(wrapper.vm.formData).toMatchObject({ Nombre: '', Especie: '', Raza: '', Sexo: 'Macho' })
  })
})
