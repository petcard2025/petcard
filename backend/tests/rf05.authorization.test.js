jest.mock('../src/config/database', () => ({ query: jest.fn() }))
jest.mock('jsonwebtoken', () => ({ verify: jest.fn(), sign: jest.fn() }), { virtual: true })
const db = require('../src/config/database')
const { authorizeVaccine } = require('../src/controllers/vaccine.controller')
const { verifyClinicalStaff } = require('../src/middlewares/auth')
const { makeResponse } = require('./helpers')

describe('RF05 - Autorización del carnet', () => {
  test.each(['cliente', 'sin-rol'])('rechaza modificaciones de rol %s', rol => {
    const req = { usuario: { Rol: rol } }
    const res = makeResponse()
    const next = jest.fn()
    verifyClinicalStaff(req, res, next)
    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })
  test.each(['veterinario', 'administrador'])('permite gestionar el carnet a %s', Rol => {
    const next = jest.fn()
    verifyClinicalStaff({ usuario: { Rol } }, makeResponse(), next)
    expect(next).toHaveBeenCalledTimes(1)
  })

  test('el veterinario solo modifica vacunas que registró', () => {
    db.query.mockImplementation((sql, params, cb) => cb(null, []))
    const res = makeResponse()
    const next = jest.fn()
    authorizeVaccine({ usuario: { Rol: 'veterinario' }, veterinario: { ID_veterinario: 7 }, params: { id: 13 } }, res, next)
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('veterinario_carnetvacunas'), [13, 7], expect.any(Function))
    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  test('el administrador puede corregir cualquier vacuna', () => {
    const next = jest.fn()
    authorizeVaccine({ usuario: { Rol: 'administrador' }, params: { id: 13 } }, makeResponse(), next)
    expect(next).toHaveBeenCalledTimes(1)
  })
})
