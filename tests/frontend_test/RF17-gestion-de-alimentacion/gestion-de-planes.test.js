// Frontend - RF17: Gestión de planes de alimentación
// El administrador gestiona todos los planes; el veterinario los crea y edita (sin poder eliminar).
// Estas vistas usan fetch directamente, así que aquí se simula fetch (no se llama al backend real).
import { mount, flushPromises } from '@vue/test-utils'
import AdminAlimentacion from '@/components/admin/admin-alimentacion.vue'
import VeterinarioAlimentacion from '@/components/veterinario/veterinario-alimentacion.vue'

const PLANES = [
  { ID_planAlimentacion: 5, ID_mascota: 1, ID_servicio: 2, Nombre_mascota: 'Luna', Nombre_servicio: 'Consulta Nutricional',
    Tipo_dieta: 'Alimento balanceado', Frecuencia: '2 veces al día', Horario: '7:00 AM · 6:00 PM', Calorias: 900,
    Fecha_inicio: '2026-11-01T00:00:00.000Z', Fecha_fin: '2026-12-01T00:00:00.000Z', Revision_nutricional: 'Activo', Observaciones: 'Pesar cada semana' },
  { ID_planAlimentacion: 6, ID_mascota: 2, ID_servicio: 2, Nombre_mascota: 'Rocky', Nombre_servicio: 'Consulta Nutricional',
    Tipo_dieta: 'Dieta blanda', Frecuencia: '3 veces al día', Calorias: 600, Revision_nutricional: 'Pendiente' },
  { ID_planAlimentacion: 7, ID_mascota: 3, ID_servicio: 2, Nombre_mascota: 'Michi', Nombre_servicio: 'Consulta Nutricional',
    Tipo_dieta: 'Dieta renal', Frecuencia: '1 vez al día', Revision_nutricional: null }
]
const MASCOTAS = [
  { ID_mascota: 1, Nombre: 'Luna', Especie: 'Gato' },
  { ID_mascota: 2, Nombre: 'Rocky', Especie: 'Perro' }
]
const SERVICIOS = [{ ID_servicio: 2, Nombre: 'Consulta Nutricional', Categoria: 'Consulta' }]
const CITAS_VET = [
  { ID_cita: 1, ID_mascota: 1, ID_servicio: 2, Nombre_mascota: 'Luna', Nombre_servicio: 'Consulta Nutricional' },
  { ID_cita: 2, ID_mascota: 1, ID_servicio: 2, Nombre_mascota: 'Luna', Nombre_servicio: 'Consulta Nutricional' },   // repetida
  { ID_cita: 3, ID_mascota: 2, ID_servicio: 2, Nombre_mascota: 'Rocky', Nombre_servicio: 'Consulta Nutricional' }
]
const CATALOGO = [{ ID_mascota: 1, Nombre: 'Luna', Especie: 'Gato', Peso: 4, Fecha_nacimiento: '2024-01-10' }]

// ---------- fetch simulado ----------
// `cambios` permite que cada prueba reemplace la respuesta de una ruta: { 'POST /alimentacion': { ok: false } }
const respuesta = (datos, ok = true, status = 200) => ({ ok, status, json: async () => datos })

function simularFetch(cambios = {}) {
  const base = {
    'GET /alimentacion': PLANES,
    'GET /mascotas': MASCOTAS,
    'GET /servicios': SERVICIOS,
    'GET /citas': CITAS_VET,
    'GET /mascotas/catalogo': CATALOGO,
    'POST /alimentacion': { ID_planAlimentacion: 99 },
    'PUT /alimentacion/5': { message: 'Plan actualizado' },
    'DELETE /alimentacion/5': { message: 'Plan eliminado' }
  }
  global.fetch = jest.fn(async (url, opciones = {}) => {
    const metodo = (opciones.method || 'GET').toUpperCase()
    const ruta = String(url).replace(/^https?:\/\/[^/]+\/api/, '')
    const clave = `${metodo} ${ruta}`
    const datos = clave in cambios ? cambios[clave] : base[clave]
    if (datos === undefined) return respuesta({ error: 'ruta no simulada: ' + clave }, false, 404)
    if (datos && datos.ok === false) return respuesta({ error: 'fallo' }, false, 500)
    return respuesta(datos)
  })
}

// Llamadas hechas con ese método a esa ruta: [{ url, opciones, cuerpo }]
const llamadas = (metodo, ruta) => global.fetch.mock.calls
  .filter(([url, op = {}]) => (op.method || 'GET').toUpperCase() === metodo && String(url).endsWith('/api' + ruta))
  .map(([url, opciones]) => ({ url, opciones, cuerpo: opciones.body ? JSON.parse(opciones.body) : undefined }))

const boton = (wrapper, texto) => wrapper.findAll('button').find(b => b.text() === texto)
const iniciarSesionComo = (Rol) => {
  localStorage.setItem('petcard_token', 'token_prueba')
  localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 1, Nombre: 'Usuario Prueba', Rol }))
}

// =====================================================================
describe('Frontend - RF-17: Gestión de planes de alimentación (administrador)', () => {
  const montar = async () => {
    const wrapper = mount(AdminAlimentacion, { global: { stubs: { teleport: true } } })
    await flushPromises()
    return wrapper
  }
  const tarjetas = (wrapper) => wrapper.findAll('.admin-card')

  beforeEach(() => {
    iniciarSesionComo('administrador')
    jest.spyOn(window, 'alert').mockImplementation(() => {})
    simularFetch()
  })
  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
  })

  describe('consulta de planes', () => {
    it('CP-01: Debería mostrar todos los planes con mascota, servicio, dieta, calorías y frecuencia', async () => {
      const wrapper = await montar()
      expect(tarjetas(wrapper)).toHaveLength(3)
      const texto = tarjetas(wrapper)[0].text()
      expect(texto).toContain('Luna')
      expect(texto).toContain('Consulta Nutricional')
      expect(texto).toContain('Alimento balanceado')
      expect(texto).toContain('900 cal • 2 veces al día')
      expect(texto).toContain('Inicio: 2026-11-01')
      expect(texto).toContain('Pesar cada semana')
    })

    it('CP-02: Cada plan muestra su estado; si no tiene estado se ve como PENDIENTE', async () => {
      const wrapper = await montar()
      const badges = wrapper.findAll('.badge').map(b => b.text())
      expect(badges).toEqual(['ACTIVO', 'PENDIENTE', 'PENDIENTE'])
    })

    it('CP-03: Todas las peticiones al servidor viajan con el token de la sesión', async () => {
      await montar()
      expect(global.fetch).toHaveBeenCalled()
      for (const [, op] of global.fetch.mock.calls) {
        expect(op.headers.Authorization).toBe('Bearer token_prueba')
      }
    })

    it('CP-04: Si no hay planes, debería mostrar "No se encontraron planes."', async () => {
      simularFetch({ 'GET /alimentacion': [] })
      const wrapper = await montar()
      expect(tarjetas(wrapper)).toHaveLength(0)
      expect(wrapper.text()).toContain('No se encontraron planes.')
    })

    it('CP-05: Si falla el servidor, debería avisar que no se pudo conectar', async () => {
      simularFetch({ 'GET /alimentacion': { ok: false } })
      const wrapper = await montar()
      expect(wrapper.text()).toContain('No se pudo conectar con el servidor.')
    })
  })

  describe('búsqueda y filtro', () => {
    it('CP-06: Buscar por nombre de mascota deja solo sus planes', async () => {
      const wrapper = await montar()
      wrapper.vm.busqueda = 'rocky'
      await wrapper.vm.$nextTick()
      expect(tarjetas(wrapper)).toHaveLength(1)
      expect(tarjetas(wrapper)[0].text()).toContain('Rocky')
    })

    it('CP-07: También se puede buscar por tipo de dieta', async () => {
      const wrapper = await montar()
      wrapper.vm.busqueda = 'renal'
      await wrapper.vm.$nextTick()
      expect(tarjetas(wrapper)).toHaveLength(1)
      expect(tarjetas(wrapper)[0].text()).toContain('Michi')
    })

    it('CP-08: El filtro "Activo" muestra solo los planes activos', async () => {
      const wrapper = await montar()
      await wrapper.find('select.filter-select').setValue('Activo')
      expect(tarjetas(wrapper)).toHaveLength(1)
      expect(tarjetas(wrapper)[0].text()).toContain('Luna')
    })

    it('CP-09: El filtro "Pendiente" muestra los planes pendientes', async () => {
      const wrapper = await montar()
      await wrapper.find('select.filter-select').setValue('Pendiente')
      expect(tarjetas(wrapper).map(t => t.text()).some(t => t.includes('Rocky'))).toBe(true)
    })

    it('CP-10: Volver a "Todos" muestra de nuevo todos los planes', async () => {
      const wrapper = await montar()
      await wrapper.find('select.filter-select').setValue('Activo')
      await wrapper.find('select.filter-select').setValue('Todos')
      expect(tarjetas(wrapper)).toHaveLength(3)
    })

    it.todo('el filtro "Pendiente" debería incluir también los planes sin estado (hoy se ven como PENDIENTE pero el filtro los deja fuera)')
  })

  describe('crear plan', () => {
    const abrirNuevo = async (wrapper) => { await boton(wrapper, '+ Nuevo Plan').trigger('click') }
    const selectsSimples = (wrapper) => wrapper.findAll('.modal select:not(.co-select)')

    it('CP-11: "+ Nuevo Plan" abre el formulario con las mascotas y los servicios disponibles', async () => {
      const wrapper = await montar()
      await abrirNuevo(wrapper)
      expect(wrapper.find('.modal h3').text()).toBe('Nuevo Plan de Alimentación')
      const [mascotas, servicios] = selectsSimples(wrapper)
      expect(mascotas.findAll('option').map(o => o.text())).toEqual(['-- Selecciona mascota --', 'Luna', 'Rocky'])
      expect(servicios.findAll('option').map(o => o.text())).toEqual(['-- Selecciona servicio --', 'Consulta Nutricional'])
    })

    it('CP-12: Sin mascota o servicio, no se crea y avisa que hay que seleccionarlos', async () => {
      const wrapper = await montar()
      await abrirNuevo(wrapper)
      await boton(wrapper.find('.modal-footer'), 'Agregar').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Selecciona la mascota y el servicio.')
      expect(llamadas('POST', '/alimentacion')).toHaveLength(0)
    })

    it('CP-13: Con los datos completos, envía el plan al servidor (POST), cierra el formulario y recarga la lista', async () => {
      const wrapper = await montar()
      await abrirNuevo(wrapper)
      const [mascotas, servicios] = selectsSimples(wrapper)
      await mascotas.setValue('1')
      await servicios.setValue('2')
      Object.assign(wrapper.vm.nuevoPlan, { Tipo_dieta: 'Dieta blanda', Frecuencia: '2 veces al día', Calorias: 750, Fecha_inicio: '2026-12-01' })
      await boton(wrapper.find('.modal-footer'), 'Agregar').trigger('click')
      await flushPromises()

      const envios = llamadas('POST', '/alimentacion')
      expect(envios).toHaveLength(1)
      expect(envios[0].opciones.headers['Content-Type']).toBe('application/json')
      expect(envios[0].cuerpo).toMatchObject({ Tipo_dieta: 'Dieta blanda', Frecuencia: '2 veces al día', Calorias: 750, Fecha_inicio: '2026-12-01' })
      expect(String(envios[0].cuerpo.ID_mascota)).toBe('1')
      expect(String(envios[0].cuerpo.ID_servicio)).toBe('2')
      expect(llamadas('GET', '/alimentacion')).toHaveLength(2)   // carga inicial + recarga
      expect(wrapper.find('.modal').exists()).toBe(false)
    })

    it('CP-14: Un plan nuevo empieza con estado "Pendiente"', async () => {
      const wrapper = await montar()
      await abrirNuevo(wrapper)
      expect(wrapper.vm.nuevoPlan.Revision_nutricional).toBe('Pendiente')
    })

    it('CP-15: Si el servidor falla al crear, avisa del error', async () => {
      simularFetch({ 'POST /alimentacion': { ok: false } })
      const wrapper = await montar()
      await abrirNuevo(wrapper)
      Object.assign(wrapper.vm.nuevoPlan, { ID_mascota: 1, ID_servicio: 2 })
      await boton(wrapper.find('.modal-footer'), 'Agregar').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Error al crear el plan.')
    })

    it('CP-16: "Cancelar" cierra el formulario sin enviar nada', async () => {
      const wrapper = await montar()
      await abrirNuevo(wrapper)
      await boton(wrapper, 'Cancelar').trigger('click')
      expect(wrapper.find('.modal').exists()).toBe(false)
      expect(llamadas('POST', '/alimentacion')).toHaveLength(0)
    })
  })

  describe('editar plan', () => {
    const abrirEditar = async (wrapper, indice = 0) => { await boton(tarjetas(wrapper)[indice], 'Editar').trigger('click') }

    it('CP-17: "Editar" abre el formulario con los datos del plan y las fechas en formato yyyy-MM-dd', async () => {
      const wrapper = await montar()
      await abrirEditar(wrapper)
      expect(wrapper.find('.modal h3').text()).toBe('Editar Plan de Alimentación')
      expect(wrapper.find('.modal input[type="number"]').element.value).toBe('900')
      const fechas = wrapper.findAll('.modal input[type="date"]').map(i => i.element.value)
      expect(fechas).toEqual(['2026-11-01', '2026-12-01'])
    })

    it('CP-18: Al guardar, envía los cambios del plan indicado (PUT) y recarga la lista', async () => {
      const wrapper = await montar()
      await abrirEditar(wrapper)
      await wrapper.find('.modal input[type="number"]').setValue('1000')
      await boton(wrapper, 'Guardar').trigger('click')
      await flushPromises()

      const envios = llamadas('PUT', '/alimentacion/5')
      expect(envios).toHaveLength(1)
      expect(envios[0].cuerpo).toMatchObject({ ID_planAlimentacion: 5, Tipo_dieta: 'Alimento balanceado', Fecha_inicio: '2026-11-01' })
      expect(Number(envios[0].cuerpo.Calorias)).toBe(1000)
      expect(llamadas('GET', '/alimentacion')).toHaveLength(2)
      expect(wrapper.find('.modal').exists()).toBe(false)
    })

    it('CP-19: Al cambiar la frecuencia, el horario que ya no corresponde se borra', async () => {
      const wrapper = await montar()
      await abrirEditar(wrapper)
      expect(wrapper.vm.planSeleccionado.Horario).toBe('7:00 AM · 6:00 PM')
      const selectFrecuencia = wrapper.findAll('.modal select.co-select')[1]
      await selectFrecuencia.setValue('1 vez al día')
      expect(wrapper.vm.planSeleccionado.Frecuencia).toBe('1 vez al día')
      expect(wrapper.vm.planSeleccionado.Horario).toBe('')
    })

    it('CP-20: Si el nuevo horario sigue siendo válido para la frecuencia, se conserva', async () => {
      const wrapper = await montar()
      await abrirEditar(wrapper)
      await wrapper.findAll('.modal select.co-select')[1].setValue('2 – 3 veces al día')
      expect(wrapper.vm.planSeleccionado.Horario).toBe('7:00 AM · 6:00 PM')
    })

    it('CP-21: Si el servidor falla al guardar, avisa del error', async () => {
      simularFetch({ 'PUT /alimentacion/5': { ok: false } })
      const wrapper = await montar()
      await abrirEditar(wrapper)
      await boton(wrapper, 'Guardar').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Error al guardar los cambios.')
    })

    it('CP-22: Editar y cancelar no envía nada al servidor', async () => {
      const wrapper = await montar()
      await abrirEditar(wrapper)
      await boton(wrapper, 'Cancelar').trigger('click')
      expect(llamadas('PUT', '/alimentacion/5')).toHaveLength(0)
      expect(wrapper.find('.modal').exists()).toBe(false)
    })
  })

  describe('eliminar plan', () => {
    const pedirEliminar = async (wrapper, indice = 0) => { await boton(tarjetas(wrapper)[indice], 'Eliminar').trigger('click') }

    it('CP-23: "Eliminar" pide confirmación mostrando el nombre de la mascota', async () => {
      const wrapper = await montar()
      await pedirEliminar(wrapper)
      expect(wrapper.find('.modal h3').text()).toBe('¿Eliminar plan?')
      expect(wrapper.find('.modal strong').text()).toBe('Luna')
      expect(llamadas('DELETE', '/alimentacion/5')).toHaveLength(0)
    })

    it('CP-24: Al confirmar, elimina solo ese plan (DELETE) y recarga la lista', async () => {
      const wrapper = await montar()
      await pedirEliminar(wrapper)
      await boton(wrapper.find('.modal'), 'Eliminar').trigger('click')
      await flushPromises()
      expect(llamadas('DELETE', '/alimentacion/5')).toHaveLength(1)
      expect(llamadas('GET', '/alimentacion')).toHaveLength(2)
      expect(wrapper.find('.modal').exists()).toBe(false)
    })

    it('CP-25: Si cancela la confirmación, no se elimina nada', async () => {
      const wrapper = await montar()
      await pedirEliminar(wrapper)
      await boton(wrapper, 'Cancelar').trigger('click')
      expect(llamadas('DELETE', '/alimentacion/5')).toHaveLength(0)
      expect(tarjetas(wrapper)).toHaveLength(3)
    })

    it('CP-26: Si el servidor falla al eliminar, avisa del error', async () => {
      simularFetch({ 'DELETE /alimentacion/5': { ok: false } })
      const wrapper = await montar()
      await pedirEliminar(wrapper)
      await boton(wrapper.find('.modal'), 'Eliminar').trigger('click')
      await flushPromises()
      expect(window.alert).toHaveBeenCalledWith('Error al eliminar el plan.')
    })
  })
})

// =====================================================================
describe('Frontend - RF-17: Gestión de planes de alimentación (veterinario)', () => {
  const montar = async () => {
    const wrapper = mount(VeterinarioAlimentacion, { global: { stubs: { teleport: true } } })
    await flushPromises()
    return wrapper
  }
  const filasPlanes = (wrapper) => wrapper.findAll('tbody tr')

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
  })

  describe('como veterinario', () => {
    beforeEach(() => {
      iniciarSesionComo('veterinario')
      simularFetch()
    })

    it('CP-27: Debería listar los planes de alimentación', async () => {
      const wrapper = await montar()
      expect(filasPlanes(wrapper)).toHaveLength(3)
      expect(filasPlanes(wrapper)[0].text()).toContain('Luna')
      expect(filasPlanes(wrapper)[0].text()).toContain('900 cal')
    })

    it('CP-28: Puede ver el detalle y editar un plan, pero NO eliminarlo', async () => {
      const wrapper = await montar()
      const botones = filasPlanes(wrapper)[0].findAll('button').map(b => b.text())
      expect(botones).toEqual(['Detalle', 'Editar'])
    })

    it('CP-29: Las mascotas que puede atender salen de sus propias citas, sin repetir mascota y servicio', async () => {
      const wrapper = await montar()
      expect(llamadas('GET', '/citas')).toHaveLength(1)
      expect(llamadas('GET', '/mascotas')).toHaveLength(0)       // un veterinario no lista todas las mascotas
      expect(wrapper.vm.opcionesAtendidas).toHaveLength(2)        // 3 citas, una repetida
    })

    it('CP-30: Solo puede asignar planes a mascotas que ya atendió', async () => {
      const wrapper = await montar()
      expect(wrapper.vm.puedeAsignar({ ID_mascota: 1 })).toBe(true)
      expect(wrapper.vm.puedeAsignar({ ID_mascota: 77 })).toBe(false)
    })

    it('CP-31: Para crear un plan exige mascota, tipo de dieta, frecuencia y calorías (y no envía nada)', async () => {
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Plan').trigger('click')
      await boton(wrapper, 'Crear plan').trigger('click')
      await flushPromises()
      expect(wrapper.vm.error).toBe('Selecciona la mascota y completa al menos tipo de dieta, frecuencia y calorías.')
      expect(llamadas('POST', '/alimentacion')).toHaveLength(0)
    })

    it('CP-32: Con los datos completos crea el plan: calorías como número y fechas vacías como null', async () => {
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Plan').trigger('click')
      Object.assign(wrapper.vm.nuevoPlan, { ID_mascota: '1', ID_servicio: '2', Tipo_dieta: 'Dieta blanda', Frecuencia: '2 veces al día', Calorias: '800' })
      await boton(wrapper, 'Crear plan').trigger('click')
      await flushPromises()

      const envios = llamadas('POST', '/alimentacion')
      expect(envios).toHaveLength(1)
      expect(envios[0].cuerpo).toMatchObject({ ID_mascota: '1', ID_servicio: '2', Tipo_dieta: 'Dieta blanda', Calorias: 800, Fecha_inicio: null, Fecha_fin: null, Revision_nutricional: 'Activo' })
      expect(envios[0].opciones.headers.Authorization).toBe('Bearer token_prueba')
      expect(wrapper.find('.modal-overlay').exists()).toBe(false)
    })

    it('CP-33: Si el servidor rechaza el plan, muestra un aviso y el formulario sigue abierto', async () => {
      simularFetch({ 'POST /alimentacion': { ok: false } })
      const wrapper = await montar()
      await boton(wrapper, '+ Nuevo Plan').trigger('click')
      Object.assign(wrapper.vm.nuevoPlan, { ID_mascota: '1', ID_servicio: '2', Tipo_dieta: 'Dieta blanda', Frecuencia: '2 veces al día', Calorias: '800' })
      await boton(wrapper, 'Crear plan').trigger('click')
      await flushPromises()
      expect(wrapper.vm.error).toBe('No se pudo crear el plan de alimentación.')
      expect(wrapper.find('.modal-overlay').exists()).toBe(true)
    })

    it('CP-34: Al editar un plan, envía los cambios (PUT) con las fechas en formato yyyy-MM-dd', async () => {
      const wrapper = await montar()
      await boton(filasPlanes(wrapper)[0], 'Editar').trigger('click')
      await boton(wrapper, 'Guardar cambios').trigger('click')
      await flushPromises()
      const envios = llamadas('PUT', '/alimentacion/5')
      expect(envios).toHaveLength(1)
      expect(envios[0].cuerpo).toMatchObject({ ID_planAlimentacion: 5, Calorias: 900, Fecha_inicio: '2026-11-01', Fecha_fin: '2026-12-01' })
    })
  })

  describe('como administrador', () => {
    beforeEach(() => {
      iniciarSesionComo('administrador')
      simularFetch()
    })

    it('CP-35: Puede eliminar planes: aparece el botón "Eliminar" en cada fila', async () => {
      const wrapper = await montar()
      const botones = filasPlanes(wrapper)[0].findAll('button').map(b => b.text())
      expect(botones).toEqual(['Detalle', 'Editar', 'Eliminar'])
    })

    it('CP-36: Lista todas las mascotas (no depende de sus citas) y puede asignar planes a cualquiera', async () => {
      const wrapper = await montar()
      expect(llamadas('GET', '/mascotas')).toHaveLength(1)
      expect(llamadas('GET', '/citas')).toHaveLength(0)
      expect(wrapper.vm.puedeAsignar({ ID_mascota: 77 })).toBe(true)
    })

    it('CP-37: Al confirmar la eliminación, borra solo ese plan (DELETE) y recarga la lista', async () => {
      const wrapper = await montar()
      await boton(filasPlanes(wrapper)[0], 'Eliminar').trigger('click')
      await boton(wrapper.find('.modal-overlay'), 'Eliminar').trigger('click')
      await flushPromises()
      expect(llamadas('DELETE', '/alimentacion/5')).toHaveLength(1)
      expect(llamadas('GET', '/alimentacion')).toHaveLength(2)
    })
  })
})
