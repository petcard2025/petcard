// RF-011 · Gestionar citas — VETERINARIO (frontend)
// Ve solo las citas asignadas a él, las filtra por estado, confirma las Pendientes (con observaciones),
// marca como Completada la que atiende y cancela pidiendo confirmación.
import { describe, test, expect } from 'vitest'
import VeterinarioCitas from '@frontend/components/veterinario/veterinario-citas.vue'
import { montar, simularFetch, llamadas, cuerpoDe, flushPromises } from '@pruebas/helpers/montaje.js'

const CITAS = [
  { ID_cita: 10, ID_veterinario: 5, ID_servicio: 4, Nombre_mascota: 'Firulais', Nombre_cliente: 'Ana López', Nombre_servicio: 'Consulta', Fecha: '2099-01-10', Hora: '09:00:00', Motivo: 'Control', Observaciones: null, Estado: 'Pendiente' },
  { ID_cita: 11, ID_veterinario: 5, ID_servicio: 5, Nombre_mascota: 'Misu', Nombre_cliente: 'Luis Gómez', Nombre_servicio: 'Vacunación', Fecha: '2099-01-11', Hora: '10:00:00', Motivo: 'Vacuna', Observaciones: 'Traer carnet', Estado: 'Confirmada' },
  { ID_cita: 12, ID_veterinario: 5, ID_servicio: 4, Nombre_mascota: 'Rex', Nombre_cliente: 'Eva Ruiz', Nombre_servicio: 'Consulta', Fecha: '2099-01-12', Hora: '11:00:00', Motivo: '', Observaciones: null, Estado: 'Cancelada' },
  { ID_cita: 13, ID_veterinario: 5, ID_servicio: 4, Nombre_mascota: 'Canela', Nombre_cliente: 'Ana López', Nombre_servicio: 'Consulta', Fecha: '2020-01-01', Hora: '09:00:00', Motivo: '', Observaciones: null, Estado: 'Pendiente' },
  { ID_cita: 20, ID_veterinario: 9, ID_servicio: 4, Nombre_mascota: 'AjenaDeOtroVet', Nombre_cliente: 'Zoe Díaz', Nombre_servicio: 'Consulta', Fecha: '2099-01-10', Hora: '14:00:00', Motivo: '', Observaciones: null, Estado: 'Pendiente' }
]
const botonCon = (w, texto) => w.findAll('button').find(b => b.text().includes(texto))

async function abrir(rutasExtra = {}) {
  const fetchMock = simularFetch({
    'GET /citas': CITAS,
    'PATCH /citas/10': { message: 'Cita actualizada parcialmente' },
    'PATCH /citas/11': { message: 'Cita actualizada parcialmente' },
    'PUT /citas/10': { message: 'Cita actualizada' },
    ...rutasExtra
  })
  const { envoltura } = await montar(VeterinarioCitas, { rol: 'veterinario' })
  return { envoltura, fetchMock }
}

describe('RF-011 · Veterinario · consulta de su agenda', () => {
  test('pide las citas con su token', async () => {
    const { fetchMock } = await abrir()
    const [llamada] = llamadas(fetchMock, 'GET', '/citas')
    expect(llamada[1].headers.Authorization).toMatch(/^Bearer /)
  })

  test('muestra solo las citas asignadas a él (no las de otro veterinario)', async () => {
    const { envoltura } = await abrir()
    const texto = envoltura.text()
    expect(texto).toContain('Firulais')
    expect(texto).toContain('Misu')
    expect(texto).not.toContain('AjenaDeOtroVet')
  })

  test('las pestañas cuentan las citas de cada estado (incluidas las Pasadas)', async () => {
    const { envoltura } = await abrir()
    const pestana = (n) => envoltura.findAll('button.vet-tab').find(b => b.text().includes(n)).text()
    expect(pestana('Todas')).toContain('4')
    expect(pestana('Pendientes')).toContain('1')
    expect(pestana('Confirmadas')).toContain('1')
    expect(pestana('Canceladas')).toContain('1')
    expect(pestana('Pasadas')).toContain('1')
  })

  test('filtra por estado y busca por mascota, cliente o servicio', async () => {
    const { envoltura } = await abrir()
    await envoltura.findAll('button.vet-tab').find(b => b.text().includes('Confirmadas')).trigger('click')
    expect(envoltura.text()).toContain('Misu')
    expect(envoltura.text()).not.toContain('Firulais')
    await envoltura.findAll('button.vet-tab').find(b => b.text().includes('Todas')).trigger('click')
    await envoltura.find('input[placeholder^="Buscar"]').setValue('vacunación')
    expect(envoltura.text()).toContain('Misu')
    expect(envoltura.text()).not.toContain('Firulais')
  })

  test('si el servidor no responde, avisa que no se pudo conectar', async () => {
    simularFetch({})
    const { envoltura } = await montar(VeterinarioCitas, { rol: 'veterinario' })
    expect(envoltura.text()).toContain('No se pudo conectar con el servidor')
  })
})

describe('RF-011 · Veterinario · confirma, completa y cancela', () => {
  test('confirma una cita Pendiente: PATCH solo con el Estado "Confirmada"', async () => {
    const { envoltura, fetchMock } = await abrir()
    await botonCon(envoltura, 'Confirmar').trigger('click')
    await flushPromises()
    const [llamada] = llamadas(fetchMock, 'PATCH', '/citas/10')
    expect(cuerpoDe(llamada)).toEqual({ Estado: 'Confirmada' })
    expect(llamada[1].headers.Authorization).toMatch(/^Bearer /)
  })

  test('agregar observaciones a una Pendiente la deja Confirmada y guarda las notas (PUT)', async () => {
    const { envoltura, fetchMock } = await abrir()
    await botonCon(envoltura, 'Notas').trigger('click')
    await envoltura.find('textarea').setValue('Revisar peso en el próximo control')
    await botonCon(envoltura, 'Confirmar y guardar').trigger('click')
    await flushPromises()
    const [llamada] = llamadas(fetchMock, 'PUT', '/citas/10')
    expect(cuerpoDe(llamada)).toMatchObject({ Observaciones: 'Revisar peso en el próximo control', Estado: 'Confirmada', ID_veterinario: 5 })
  })

  test('marca como Completada una cita Confirmada', async () => {
    const { envoltura, fetchMock } = await abrir()
    await botonCon(envoltura, 'Completar').trigger('click')
    await flushPromises()
    expect(cuerpoDe(llamadas(fetchMock, 'PATCH', '/citas/11')[0])).toEqual({ Estado: 'Completada' })
  })

  test('cancelar pide confirmación: sin confirmar no se envía nada, al confirmar se envía "Cancelada"', async () => {
    const { envoltura, fetchMock } = await abrir()
    await botonCon(envoltura, 'Cancelar').trigger('click')
    expect(envoltura.text()).toContain('mantenerla')
    await botonCon(envoltura, 'No, mantenerla').trigger('click')
    expect(llamadas(fetchMock, 'PATCH', '/citas')).toHaveLength(0)
    await botonCon(envoltura, 'Cancelar').trigger('click')
    await botonCon(envoltura, 'Sí, cancelar cita').trigger('click')
    await flushPromises()
    expect(cuerpoDe(llamadas(fetchMock, 'PATCH', '/citas/10')[0])).toEqual({ Estado: 'Cancelada' })
  })

  test('si el servidor rechaza el cambio (por ejemplo 403), muestra el mensaje y no cambia nada', async () => {
    const { responder } = await import('@pruebas/helpers/montaje.js')
    const { envoltura } = await abrir({ 'PATCH /citas/10': responder(403, { error: 'No puedes modificar citas de otro veterinario.' }) })
    await botonCon(envoltura, 'Confirmar').trigger('click')
    await flushPromises()
    expect(envoltura.text()).toContain('No puedes modificar citas de otro veterinario.')
  })
})
