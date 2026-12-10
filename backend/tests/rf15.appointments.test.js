jest.mock('../src/config/database', () => ({ query: jest.fn() }))
jest.mock('jsonwebtoken', () => ({ verify: jest.fn(), sign: jest.fn() }), { virtual: true })
jest.mock('express', () => ({ Router: () => {
  const router = { stack: [] }
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    router[method] = (path, ...handlers) => router.stack.push({ route: { path, methods: { [method]: true }, stack: handlers.map(handle => ({ name: handle.name })) } })
  }
  return router
} }), { virtual: true })
jest.mock('../src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn().mockResolvedValue('event-1') }))
jest.mock('../src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn().mockResolvedValue(undefined) }))

const db = require('../src/config/database')
const { crearEventoCalendar } = require('../src/services/google-calendar.service')
const controller = require('../src/controllers/appointment.controller')
const routes = require('../src/routes/appointment.routes')
const { makeResponse } = require('./helpers')

describe('RF15 - Gestión de citas', () => {
  beforeEach(() => { jest.clearAllMocks() })

  test('cliente consulta solo sus propias citas', async () => {
    const own = [{ ID_cita: 4 }]
    db.query.mockImplementation((sql, params, cb) => cb(null, own))
    const res = makeResponse()
    await controller.getAppointments({ usuario: { Rol: 'cliente', ID_usuario: 20 } }, res)
    expect(db.query.mock.calls[0][0]).toContain('ci.ID_cliente = (SELECT ID_cliente FROM cliente WHERE ID_usuario = ?)')
    expect(db.query.mock.calls[0][1]).toEqual([20])
    expect(res.body).toEqual(own)
  })

  test('veterinario consulta solo citas asignadas y administrador consulta todas', async () => {
    const resVet = makeResponse()
    db.query.mockImplementationOnce((sql, params, cb) => cb(null, []))
    await controller.getAppointments({ usuario: { Rol: 'veterinario' }, veterinario: { ID_veterinario: 6 } }, resVet)
    expect(db.query.mock.calls[0][0]).toContain('WHERE ci.ID_veterinario = ?')
    expect(db.query.mock.calls[0][1]).toEqual([6])
    const resAdmin = makeResponse()
    db.query.mockImplementationOnce((sql, params, cb) => cb(null, []))
    await controller.getAppointments({ usuario: { Rol: 'administrador' } }, resAdmin)
    expect(db.query.mock.calls[1][0]).not.toContain('WHERE ci.ID_veterinario')
  })

  test('cliente crea cita para una mascota propia y rechaza cruce de horario', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cliente FROM cliente')) return cb(null, [{ ID_cliente: 20 }])
      if (sql.startsWith('SELECT ID_mascota FROM mascota')) return cb(null, [{ ID_mascota: 7 }])
      if (sql.startsWith('SELECT ID_cita FROM cita')) return cb(null, [])
      if (sql.startsWith('INSERT INTO cita')) return cb(null, { insertId: 44 })
      if (sql.startsWith('UPDATE cita SET Google_Event_ID')) return cb(null, { affectedRows: 1 })
      if (sql.includes('SELECT c.ID_usuario')) return cb(null, [{ ID_usuario: 20, Nombre_mascota: 'Luna', Nombre_servicio: 'Vacunación' }])
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.createAppointment({ usuario: { Rol: 'cliente', ID_usuario: 2 }, body: {
      ID_cliente: 999, ID_mascota: 7, ID_servicio: 3, ID_veterinario: 6,
      Fecha: '2026-12-30', Hora: '10:00', Motivo: 'Control'
    } }, res)
    await new Promise(resolve => setImmediate(resolve))
    expect(db.query.mock.calls.find(call => call[0].startsWith('INSERT INTO cita'))[1][0]).toBe(20)
    expect(res.statusCode).toBe(201)
    expect(res.body).toMatchObject({ ID_cita: 44, ID_cliente: 20 })
    expect(crearEventoCalendar).toHaveBeenCalledTimes(1)
  })

  test('rechaza una cita si ya existe horario activo para el veterinario', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cliente FROM cliente')) return cb(null, [{ ID_cliente: 20 }])
      if (sql.startsWith('SELECT ID_mascota FROM mascota')) return cb(null, [{ ID_mascota: 7 }])
      if (sql.startsWith('SELECT ID_cita FROM cita')) return cb(null, [{ ID_cita: 9 }])
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.createAppointment({ usuario: { Rol: 'cliente', ID_usuario: 2 }, body: {
      ID_mascota: 7, ID_servicio: 3, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00'
    } }, res)
    expect(res.statusCode).toBe(409)
    expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining('INSERT INTO cita'), expect.anything(), expect.any(Function))
  })

  test('cliente no agenda una mascota que pertenece a otra cuenta', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cliente FROM cliente')) return cb(null, [{ ID_cliente: 20 }])
      if (sql.startsWith('SELECT ID_mascota FROM mascota')) return cb(null, [])
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.createAppointment({ usuario: { Rol: 'cliente', ID_usuario: 2 }, body: {
      ID_mascota: 7, ID_servicio: 3, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00'
    } }, res)
    expect(res.statusCode).toBe(403)
  })

  test('cliente puede modificar su cita, pero no una ajena', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cita, ID_cliente')) return cb(null, [{ ID_cita: 44, ID_cliente: 20, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00' }])
      if (sql.startsWith('SELECT ID_cliente FROM cliente')) return cb(null, [{ ID_cliente: 20 }])
      if (sql.startsWith('SELECT ID_cita FROM cita')) return cb(null, [])
      if (sql.startsWith('UPDATE cita SET')) return cb(null, { affectedRows: 1 })
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.patchAppointment({ usuario: { Rol: 'cliente', ID_usuario: 2 }, params: { id: '44' }, body: { Fecha: '2026-12-29', Hora: '11:00' } }, res)
    expect(res.body).toEqual({ message: 'Cita actualizada parcialmente' })
    expect(db.query.mock.calls.find(call => call[0].startsWith('UPDATE cita'))[1]).toEqual(['2026-12-29', '11:00', '44'])

    db.query.mockReset()
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cita, ID_cliente')) return cb(null, [{ ID_cita: 44, ID_cliente: 21, ID_veterinario: 6 }])
      if (sql.startsWith('SELECT ID_cliente FROM cliente')) return cb(null, [{ ID_cliente: 20 }])
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const denied = makeResponse()
    await controller.patchAppointment({ usuario: { Rol: 'cliente', ID_usuario: 2 }, params: { id: '44' }, body: { Motivo: 'Cambio' } }, denied)
    expect(denied.statusCode).toBe(403)
    expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE cita'), expect.anything(), expect.any(Function))
  })

  test('veterinario no modifica citas asignadas a otro profesional', async () => {
    db.query.mockImplementation((sql, params, cb) => cb(null, [{ ID_cita: 44, ID_cliente: 20, ID_veterinario: 6 }]))
    const res = makeResponse()
    await controller.patchAppointment({ usuario: { Rol: 'veterinario' }, veterinario: { ID_veterinario: 8 }, params: { id: '44' }, body: { Estado: 'Completada' } }, res)
    expect(res.statusCode).toBe(403)
    expect(db.query).toHaveBeenCalledTimes(1)
  })

  test('administrador puede reprogramar cualquier cita, comprobando el nuevo horario', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cita, ID_cliente')) return cb(null, [{ ID_cita: 44, ID_cliente: 20, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00' }])
      if (sql.startsWith('SELECT ID_cita FROM cita')) return cb(null, [])
      if (sql.startsWith('UPDATE cita SET')) return cb(null, { affectedRows: 1 })
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.updateAppointment({ usuario: { Rol: 'administrador' }, params: { id: '44' }, body: { Fecha: '2026-12-29', Hora: '12:00', ID_veterinario: 9 } }, res)
    expect(res.body).toEqual({ message: 'Cita actualizada' })
  })

  test('cliente cancela solo su cita y la marca como cancelada', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('SELECT ID_cita, ID_cliente')) return cb(null, [{ ID_cita: 44, ID_cliente: 20, ID_veterinario: 6 }])
      if (sql.startsWith('SELECT ID_cliente FROM cliente')) return cb(null, [{ ID_cliente: 20 }])
      if (sql.startsWith("UPDATE cita SET Estado='Cancelada'")) return cb(null, { affectedRows: 1 })
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.deleteAppointment({ usuario: { Rol: 'cliente', ID_usuario: 2 }, params: { id: '44' } }, res)
    expect(db.query).toHaveBeenCalledWith("UPDATE cita SET Estado='Cancelada' WHERE ID_cita=?", ['44'], expect.any(Function))
    expect(res.body).toEqual({ message: 'Cita cancelada' })
  })

  test('DELETE usa permisos por rol y no queda limitado únicamente al admin', () => {
    const route = routes.stack.find(layer => layer.route?.path === '/:id' && layer.route.methods.delete)?.route
    expect(route.stack.map(layer => layer.name)).toEqual(['verifyToken', 'cargarVeterinario', 'deleteAppointment'])
  })
})
