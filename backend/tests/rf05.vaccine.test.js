jest.mock('../src/config/database', () => ({ query: jest.fn() }))
jest.mock('../src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn().mockResolvedValue(undefined) }))

const db = require('../src/config/database')
const { crearNotificacionAutomatica } = require('../src/services/notification.service')
const controller = require('../src/controllers/vaccine.controller')
const { makeResponse } = require('./helpers')

describe('RF05 - Carnet digital de vacunas', () => {
  beforeEach(() => { jest.clearAllMocks() })

  test('guarda fecha, lote, estado y profesional responsable; avisa la próxima dosis', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('INSERT INTO carnetvacunas')) return cb(null, { insertId: 31 })
      if (sql.startsWith('INSERT INTO veterinario_carnetvacunas')) return cb(null, { insertId: 8 })
      if (sql.includes('SELECT c.ID_usuario')) return cb(null, [{ ID_usuario: 5, Nombre_mascota: 'Luna' }])
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const req = {
      usuario: { Rol: 'veterinario' }, veterinario: { ID_veterinario: 9 },
      body: { ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Rabia', Lote: 'R-2026', Fecha_aplicacion: '2026-12-01', Proxima_dosis: '2027-12-01', Estado: 'Aplicada' }
    }
    const res = makeResponse()

    await controller.createVaccine(req, res)

    expect(db.query.mock.calls[0][0]).toContain('Lote, Fecha_aplicacion, Proxima_dosis, Estado')
    expect(db.query.mock.calls[0][1]).toEqual([2, 3, 'Rabia', 'R-2026', '2026-12-01', '2027-12-01', 'Aplicada', undefined])
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO veterinario_carnetvacunas'), [9, 31], expect.any(Function))
    expect(crearNotificacionAutomatica).toHaveBeenCalledWith(5, expect.stringContaining('2027-12-01'), 'vacuna', 'Sistema')
    expect(res.statusCode).toBe(201)
    expect(res.body).toMatchObject({ ID_carnetVacunas: 31, Estado: 'Aplicada', ID_veterinario: 9 })
  })

  test('distingue una vacuna programada de una aplicada', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('INSERT INTO carnetvacunas')) return cb(null, { insertId: 32 })
      if (sql.startsWith('INSERT INTO veterinario_carnetvacunas')) return cb(null, { insertId: 9 })
      if (sql.includes('SELECT c.ID_usuario')) return cb(null, [])
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.createVaccine({ veterinario: { ID_veterinario: 9 }, body: {
      ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Triple', Lote: 'T-1', Fecha_aplicacion: null, Proxima_dosis: '2027-01-10'
    } }, res)
    expect(db.query.mock.calls[0][1][4]).toBeNull()
    expect(db.query.mock.calls[0][1][6]).toBe('Programada')
    expect(res.body.Estado).toBe('Programada')
  })

  test('rechaza registros sin lote o responsable', async () => {
    const res = makeResponse()
    await controller.createVaccine({ body: { ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Rabia' } }, res)
    expect(res.statusCode).toBe(400)
    expect(db.query).not.toHaveBeenCalled()
  })

  test('permite consultar el historial con profesional asociado', async () => {
    const history = [{ ID_carnetVacunas: 31, Lote: 'R-2026', ID_veterinario: 9, Nombre_profesional: 'Dra. Ana' }]
    db.query.mockImplementation((sql, params, cb) => cb(null, history))
    const res = makeResponse()
    await controller.getVaccinesByPet({ usuario: { Rol: 'cliente', ID_usuario: 5 }, params: { id_mascota: '2' } }, res)
    expect(db.query.mock.calls[0][0]).toContain('ORDER BY cv.Fecha_aplicacion DESC')
    expect(res.body).toEqual(history)
  })
})
