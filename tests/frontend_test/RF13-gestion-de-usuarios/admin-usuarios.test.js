// Frontend - RF13: Gestión de usuarios (administrador: consultar, buscar, editar nombre/rol y eliminar)
import { mount, flushPromises, config } from '@vue/test-utils'
import AdminUsuarios from '@/components/admin/admin-usuarios.vue'
import BuscadorLupa from '@/components/shared/buscador-lupa.vue'
import { usuariosAPI } from '@/api'

const router = config.global.plugins[0]

const USUARIOS = [
  { ID_usuario: 1, Nombre: 'Luis Admin', Correo: 'luis@petcard.com', Rol: 'administrador' },
  { ID_usuario: 2, Nombre: 'Ana Vet', Correo: 'ana@petcard.com', Rol: 'veterinario' },
  { ID_usuario: 3, Nombre: 'Diego Cliente', Correo: 'diego@gmail.com', Rol: 'cliente' }
]

const iniciarSesion = (rol = 'administrador') => {
  localStorage.setItem('petcard_token', 'token_prueba')
  localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 1, Nombre: 'Luis Admin', Rol: rol }))
}

const montar = async () => {
  const wrapper = mount(AdminUsuarios)
  await flushPromises()
  return wrapper
}

describe('Frontend - RF-13: Gestión de usuarios', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    iniciarSesion()
    jest.spyOn(usuariosAPI, 'obtener').mockResolvedValue(USUARIOS)
    jest.spyOn(usuariosAPI, 'actualizar').mockResolvedValue({ message: 'Usuario actualizado' })
    jest.spyOn(usuariosAPI, 'eliminar').mockResolvedValue({ message: 'Usuario eliminado' })
    jest.spyOn(router, 'push').mockImplementation(() => {})
    window.alert = jest.fn()
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
  })

  it('CP-01: Debería listar todos los usuarios con su nombre, correo y rol', async () => {
    const wrapper = await montar()
    expect(usuariosAPI.obtener).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.usuariosFiltrados).toHaveLength(3)
    const texto = wrapper.text()
    expect(texto).toContain('Ana Vet')
    expect(texto).toContain('diego@gmail.com')
    expect(texto).toContain('veterinario')
  })

  it('CP-02: Debería mostrar un error si no se puede cargar la lista', async () => {
    usuariosAPI.obtener.mockRejectedValue(new Error('Token inválido'))
    const wrapper = await montar()
    expect(wrapper.vm.error).toBe('Token inválido')
    expect(wrapper.find('.alert-danger').text()).toContain('Token inválido')
  })

  it('CP-03: Debería filtrar los usuarios por rol', async () => {
    const wrapper = await montar()
    wrapper.vm.filtroRol = 'veterinario'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.usuariosFiltrados.map(u => u.Nombre)).toEqual(['Ana Vet'])
  })

  it.each([
    ['nombre', 'diego', ['Diego Cliente']],
    ['correo', 'petcard.com', ['Luis Admin', 'Ana Vet']],
    ['ID', '3', ['Diego Cliente']],
    ['rol', 'administrador', ['Luis Admin']]
  ])('CP-04: Debería buscar usuarios por %s', async (_campo, consulta, esperados) => {
    const wrapper = await montar()
    wrapper.vm.busqueda = consulta
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.usuariosFiltrados.map(u => u.Nombre)).toEqual(esperados)
  })

  it('CP-05: Debería avisar cuando ninguna búsqueda coincide', async () => {
    const wrapper = await montar()
    wrapper.vm.busqueda = 'zzzz'
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('No se encontraron usuarios.')
  })

  it('CP-06: Debería mostrar el buscador con sugerencias (nombre, correo y rol)', async () => {
    const wrapper = await montar()
    const buscador = wrapper.findComponent(BuscadorLupa)
    expect(buscador.exists()).toBe(true)
    expect(buscador.props('sugerencias').map(s => s.titulo)).toEqual(['Ana Vet', 'Diego Cliente', 'Luis Admin'])
  })

  it('CP-07: Debería editar el nombre y el rol de un usuario y recargar la lista', async () => {
    const wrapper = await montar()
    wrapper.vm.abrirEdicion(USUARIOS[2])
    expect(wrapper.vm.formEdit).toEqual({ Nombre: 'Diego Cliente', Rol: 'cliente' })
    wrapper.vm.formEdit.Nombre = 'Diego Pérez'
    wrapper.vm.formEdit.Rol = 'veterinario'
    await wrapper.vm.guardarEdicion(3)
    await flushPromises()
    expect(usuariosAPI.actualizar).toHaveBeenCalledWith(3, { Nombre: 'Diego Pérez', Rol: 'veterinario' })
    expect(wrapper.vm.editando).toBeNull()
    expect(usuariosAPI.obtener).toHaveBeenCalledTimes(2)
  })

  it('CP-08: Cancelar la edición no debería llamar al servidor', async () => {
    const wrapper = await montar()
    wrapper.vm.abrirEdicion(USUARIOS[1])
    wrapper.vm.cancelarEdicion()
    expect(wrapper.vm.editando).toBeNull()
    expect(usuariosAPI.actualizar).not.toHaveBeenCalled()
  })

  it('CP-09: Si el servidor rechaza la edición, debería mostrar el error', async () => {
    usuariosAPI.actualizar.mockRejectedValue(new Error('Solo administradores'))
    const wrapper = await montar()
    wrapper.vm.abrirEdicion(USUARIOS[1])
    await wrapper.vm.guardarEdicion(2)
    expect(wrapper.vm.error).toBe('Solo administradores')
  })

  it('CP-10: Eliminar pide confirmación con el nombre del usuario y solo borra al confirmar', async () => {
    const wrapper = await montar()
    wrapper.vm.confirmarEliminar(USUARIOS[2])
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.mostrarModalEliminar).toBe(true)
    expect(wrapper.text()).toContain('Diego Cliente')
    expect(usuariosAPI.eliminar).not.toHaveBeenCalled()

    await wrapper.vm.eliminarUsuario()
    await flushPromises()
    expect(usuariosAPI.eliminar).toHaveBeenCalledWith(3)
    expect(wrapper.vm.mostrarModalEliminar).toBe(false)
    expect(usuariosAPI.obtener).toHaveBeenCalledTimes(2)
  })

  it('CP-11: Si falla la eliminación, debería avisar con el mensaje del servidor', async () => {
    usuariosAPI.eliminar.mockRejectedValue(new Error('tiene registros asociados'))
    const wrapper = await montar()
    wrapper.vm.confirmarEliminar(USUARIOS[2])
    await wrapper.vm.eliminarUsuario()
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('tiene registros asociados'))
  })

  it('CP-12: Un usuario que no es administrador no debería poder entrar a esta pantalla', async () => {
    iniciarSesion('cliente')
    await montar()
    expect(router.push).toHaveBeenCalledWith('/inicio')
  })

  it('CP-13: Sin sesión iniciada debería enviar al inicio de sesión del administrador', async () => {
    localStorage.clear()
    await montar()
    expect(router.push).toHaveBeenCalledWith('/login-admin')
  })
})
