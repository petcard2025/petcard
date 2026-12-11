// Frontend - RF16: Gestión de servicios (vista del administrador)
// El administrador ve el catálogo, lo busca, y crea, edita o elimina servicios.
import { mount, flushPromises } from '@vue/test-utils'
import AdminServicios from '@/components/admin/admin-servicios.vue'
import { serviciosAPI } from '@/api'

const SERVICIOS = [
  { ID_servicio: 1, Nombre: 'Vacuna Antirrábica', Descripcion: 'Aplicación de vacuna y registro en el carnet', Categoria: 'Vacuna' },
  { ID_servicio: 2, Nombre: 'Consulta General', Descripcion: 'Revisión médica básica', Categoria: 'Consulta' },
  { ID_servicio: 3, Nombre: 'Baño y Peluquería', Descripcion: 'Higiene y cuidado del pelaje', Categoria: 'Estética' }
]

const montar = async () => {
  const wrapper = mount(AdminServicios, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}
const boton = (wrapper, texto) => wrapper.findAll('button').find(b => b.text() === texto)
const tarjetas = (wrapper) => wrapper.findAll('.admin-card')

describe('Frontend - RF-16: Gestión de servicios', () => {
  beforeEach(() => {
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 1, Nombre: 'Luis Admin', Rol: 'administrador' }))
    jest.spyOn(window, 'alert').mockImplementation(() => {})
    jest.spyOn(serviciosAPI, 'obtener').mockResolvedValue(SERVICIOS)
    jest.spyOn(serviciosAPI, 'crear')
    jest.spyOn(serviciosAPI, 'actualizar')
    jest.spyOn(serviciosAPI, 'eliminar')
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
  })

  describe('consulta del catálogo', () => {
    it('CP-01: Debería mostrar el catálogo con nombre, categoría y descripción de cada servicio', async () => {
      const wrapper = await montar()
      expect(tarjetas(wrapper)).toHaveLength(3)
      const texto = wrapper.text()
      expect(texto).toContain('Vacuna Antirrábica')
      expect(texto).toContain('Vacuna')
      expect(texto).toContain('Revisión médica básica')
      expect(serviciosAPI.obtener).toHaveBeenCalledTimes(1)
    })

    it('CP-02: Cada servicio tiene los botones "Editar" y "Eliminar"', async () => {
      const wrapper = await montar()
      const primera = tarjetas(wrapper)[0]
      expect(primera.findAll('button').map(b => b.text())).toEqual(['Editar', 'Eliminar'])
    })

    it('CP-03: Si no hay servicios, debería mostrar "No se encontraron servicios."', async () => {
      serviciosAPI.obtener.mockResolvedValue([])
      const wrapper = await montar()
      expect(tarjetas(wrapper)).toHaveLength(0)
      expect(wrapper.text()).toContain('No se encontraron servicios.')
    })

    it('CP-04: Si falla el servidor, debería avisar que no se pudo conectar', async () => {
      serviciosAPI.obtener.mockRejectedValue(new Error('sin red'))
      const wrapper = await montar()
      expect(wrapper.text()).toContain('No se pudo conectar con el servidor.')
    })
  })

  describe('búsqueda', () => {
    it('CP-05: Buscar por nombre deja solo los servicios que coinciden', async () => {
      const wrapper = await montar()
      wrapper.vm.busqueda = 'peluquer'
      await wrapper.vm.$nextTick()
      expect(tarjetas(wrapper)).toHaveLength(1)
      expect(wrapper.text()).toContain('Baño y Peluquería')
    })

    it('CP-06: La búsqueda ignora mayúsculas y tildes, y también mira la categoría', async () => {
      const wrapper = await montar()
      wrapper.vm.busqueda = 'ESTETICA'
      await wrapper.vm.$nextTick()
      expect(tarjetas(wrapper)).toHaveLength(1)
      expect(wrapper.text()).toContain('Baño y Peluquería')
    })

    it('CP-07: Si nada coincide, muestra "No se encontraron servicios."', async () => {
      const wrapper = await montar()
      wrapper.vm.busqueda = 'zzzz'
      await wrapper.vm.$nextTick()
      expect(tarjetas(wrapper)).toHaveLength(0)
      expect(wrapper.text()).toContain('No se encontraron servicios.')
    })
  })

  describe('crear servicio', () => {
    it('CP-08: "+ Nuevo Servicio" abre el formulario de creación', async () => {
      const wrapper = await montar()
      expect(wrapper.find('.modal').exists()).toBe(false)   // al inicio el formulario está cerrado
      await boton(wrapper, '+ Nuevo Servicio').trigger('click')
      expect(wrapper.find('.modal h3').text()).toBe('Nuevo Servicio')
    })

    it('CP-09: Sin nombre, no se crea y avisa que el nombre es obligatorio', async () => {
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Servicio').trigger('click')
      await boton(wrapper, 'Crear').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('El nombre es obligatorio.')
      expect(serviciosAPI.crear).not.toHaveBeenCalled()
    })

    it('CP-10: Con los datos elegidos, crea el servicio, cierra el formulario y recarga la lista', async () => {
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Servicio').trigger('click')

      // Se eligen las opciones con los selectores del formulario: categoría -> nombre -> descripción
      const selects = () => wrapper.findAll('.modal select.co-select')
      await selects()[0].setValue('Vacuna')
      await selects()[1].setValue('Vacuna Polivalente')
      await selects()[2].setValue('Refuerzo del esquema de vacunación')

      await boton(wrapper, 'Crear').trigger('click')
      await flushPromises()

      expect(serviciosAPI.crear).toHaveBeenCalledWith({
        Nombre: 'Vacuna Polivalente',
        Descripcion: 'Refuerzo del esquema de vacunación',
        Categoria: 'Vacuna'
      })
      expect(serviciosAPI.obtener).toHaveBeenCalledTimes(2)   // carga inicial + recarga
      expect(wrapper.find('.modal').exists()).toBe(false)
    })

    it('CP-11: Al elegir una categoría, el nombre solo ofrece servicios de esa categoría', async () => {
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Servicio').trigger('click')
      const selects = () => wrapper.findAll('.modal select.co-select')
      await selects()[0].setValue('Estética')
      const opciones = selects()[1].findAll('option').map(o => o.text())
      expect(opciones).toContain('Baño y Peluquería')
      expect(opciones).toContain('Corte de Uñas')
      expect(opciones).not.toContain('Radiografía')
    })

    it('CP-12: Si el servidor falla al crear, avisa del error y el formulario sigue abierto', async () => {
      serviciosAPI.crear.mockRejectedValue(new Error('fallo'))
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Servicio').trigger('click')
      wrapper.vm.nuevoServicio = { Nombre: 'Radiografía', Descripcion: '', Categoria: 'Diagnóstico' }
      await boton(wrapper, 'Crear').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Error al crear el servicio.')
      expect(wrapper.find('.modal').exists()).toBe(true)
    })

    it('CP-13: "Cancelar" cierra el formulario sin crear nada', async () => {
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Servicio').trigger('click')
      await boton(wrapper, 'Cancelar').trigger('click')
      expect(wrapper.find('.modal').exists()).toBe(false)
      expect(serviciosAPI.crear).not.toHaveBeenCalled()
    })
  })

  describe('editar servicio', () => {
    it('CP-14: "Editar" abre el formulario con los datos actuales del servicio', async () => {
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[1], 'Editar').trigger('click')
      expect(wrapper.find('.modal h3').text()).toBe('Editar Servicio')
      const valores = wrapper.findAll('.modal select.co-select').map(s => s.element.value)
      expect(valores).toEqual(['Consulta', 'Consulta General', 'Revisión médica básica'])
    })

    it('CP-15: Al guardar, envía los cambios del servicio indicado (PUT) y recarga la lista', async () => {
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[1], 'Editar').trigger('click')
      await wrapper.findAll('.modal select.co-select')[2].setValue('Atención de urgencia')
      await boton(wrapper, 'Guardar').trigger('click')
      await flushPromises()

      expect(serviciosAPI.actualizar).toHaveBeenCalledTimes(1)
      const [id, datos] = serviciosAPI.actualizar.mock.calls[0]
      expect(id).toBe(2)
      expect(datos).toMatchObject({ ID_servicio: 2, Nombre: 'Consulta General', Descripcion: 'Atención de urgencia' })
      expect(serviciosAPI.obtener).toHaveBeenCalledTimes(2)
      expect(wrapper.find('.modal').exists()).toBe(false)
    })

    it('CP-16: Editar y cancelar no modifica el servicio de la lista', async () => {
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[1], 'Editar').trigger('click')
      await wrapper.findAll('.modal select.co-select')[2].setValue('Atención de urgencia')
      await boton(wrapper, 'Cancelar').trigger('click')
      expect(serviciosAPI.actualizar).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('Revisión médica básica')
    })

    it('CP-17: Si el servidor falla al guardar, avisa del error', async () => {
      serviciosAPI.actualizar.mockRejectedValue(new Error('fallo'))
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[0], 'Editar').trigger('click')
      await boton(wrapper, 'Guardar').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Error al guardar.')
    })
  })

  describe('eliminar servicio', () => {
    it('CP-18: "Eliminar" pide confirmación mostrando el nombre del servicio', async () => {
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[2], 'Eliminar').trigger('click')
      expect(wrapper.find('.modal h3').text()).toBe('¿Eliminar servicio?')
      expect(wrapper.find('.modal strong').text()).toBe('Baño y Peluquería')
      expect(serviciosAPI.eliminar).not.toHaveBeenCalled()
    })

    it('CP-19: Al confirmar, elimina solo ese servicio y recarga la lista', async () => {
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[2], 'Eliminar').trigger('click')
      await boton(wrapper.find('.modal'), 'Eliminar').trigger('click')
      await flushPromises()
      expect(serviciosAPI.eliminar).toHaveBeenCalledWith(3)
      expect(serviciosAPI.obtener).toHaveBeenCalledTimes(2)
      expect(wrapper.find('.modal').exists()).toBe(false)
    })

    it('CP-20: Si cancela la confirmación, no se elimina nada', async () => {
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[0], 'Eliminar').trigger('click')
      await boton(wrapper, 'Cancelar').trigger('click')
      expect(serviciosAPI.eliminar).not.toHaveBeenCalled()
      expect(wrapper.find('.modal').exists()).toBe(false)
      expect(tarjetas(wrapper)).toHaveLength(3)
    })

    it('CP-21: Si el servidor falla al eliminar, avisa del error', async () => {
      serviciosAPI.eliminar.mockRejectedValue(new Error('fallo'))
      const wrapper = await montar()
      await boton(tarjetas(wrapper)[0], 'Eliminar').trigger('click')
      await boton(wrapper.find('.modal'), 'Eliminar').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Error al eliminar.')
    })
  })
})
