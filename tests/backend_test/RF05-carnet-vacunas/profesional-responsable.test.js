// RF05 - Carnet digital de vacunas (pruebas de Diego)
// Cada registro guarda fecha, lote, estado y el profesional responsable; distingue una vacuna
// programada de una aplicada; avisa la próxima dosis y el historial muestra el profesional asociado.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { crearNotificacionAutomatica } = require('../../../backend/src/services/notification.service')
const { auth, mockDb, consultasQue } = require('../helpers/pruebas')

const PERFIL_VET = [/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 9 }]]
const INSERTAR = (id) => [/INSERT INTO carnetvacunas/, { insertId: id }]
const ENLACE_OK = [/INSERT INTO veterinario_carnetvacunas/, { insertId: 8 }]
const DUENO = (filas) => [/SELECT c.ID_usuario/, filas]
const registrar = (cuerpo, rol = 'veterinario') => request(app).post('/api/vacunas').set(auth(rol)).send(cuerpo)

const APLICADA = { ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Rabia', Lote: 'R-2026', Fecha_aplicacion: '2026-12-01', Proxima_dosis: '2027-12-01', Estado: 'Aplicada' }

describe('RF05 · Registro con profesional responsable', () => {
  test('guarda fecha, lote, estado y profesional responsable; avisa la próxima dosis', async () => {
    mockDb([PERFIL_VET, INSERTAR(31), ENLACE_OK, DUENO([{ ID_usuario: 5, Nombre_mascota: 'Luna' }])])
    const res = await registrar(APLICADA)

    const [sql, params] = consultasQue(/INSERT INTO carnetvacunas/)[0]
    expect(sql).toContain('Lote, Fecha_aplicacion, Proxima_dosis, Estado')
    expect(params).toEqual([2, 3, 'Rabia', 'R-2026', '2026-12-01', '2027-12-01', 'Aplicada', undefined])
    // veterinario 9 queda asociado a la vacuna 31
    expect(consultasQue(/INSERT INTO veterinario_carnetvacunas/)[0][1]).toEqual([9, 31])
    expect(crearNotificacionAutomatica).toHaveBeenCalledWith(5, expect.stringContaining('2027-12-01'), 'vacuna', 'Sistema')
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ ID_carnetVacunas: 31, Estado: 'Aplicada', ID_veterinario: 9 })
  })

  test('distingue una vacuna programada de una aplicada', async () => {
    mockDb([PERFIL_VET, INSERTAR(32), ENLACE_OK, DUENO([])])
    const res = await registrar({ ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Triple', Lote: 'T-1', Fecha_aplicacion: null, Proxima_dosis: '2027-01-10' })
    const params = consultasQue(/INSERT INTO carnetvacunas/)[0][1]
    expect(params[4]).toBeNull()             // sin fecha de aplicación
    expect(params[6]).toBe('Programada')     // estado deducido
    expect(res.body.Estado).toBe('Programada')
  })

  test('400 si una vacuna "Aplicada" no trae fecha de aplicación', async () => {
    mockDb([PERFIL_VET])
    const res = await registrar({ ...APLICADA, Fecha_aplicacion: null })
    expect(res.status).toBe(400)
    expect(consultasQue(/INSERT INTO carnetvacunas/)).toHaveLength(0)
  })

  test('400 si una vacuna "Programada" trae fecha de aplicación', async () => {
    mockDb([PERFIL_VET])
    const res = await registrar({ ...APLICADA, Estado: 'Programada' })
    expect(res.status).toBe(400)
    expect(consultasQue(/INSERT INTO carnetvacunas/)).toHaveLength(0)
  })

  test('rechaza registros sin lote o sin responsable (el admin debe indicar el veterinario)', async () => {
    mockDb([PERFIL_VET])
    expect((await registrar({ ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Rabia' })).status).toBe(400)
    // administrador sin ID_veterinario en el cuerpo: no hay profesional responsable
    expect((await registrar({ ID_mascota: 2, ID_servicio: 3, Nombre_vacuna: 'Rabia', Lote: 'R-1' }, 'administrador')).status).toBe(400)
    expect(consultasQue(/INSERT INTO carnetvacunas/)).toHaveLength(0)
  })

  test('el administrador registra indicando el veterinario responsable', async () => {
    mockDb([INSERTAR(33), ENLACE_OK, DUENO([])])
    const res = await registrar({ ...APLICADA, ID_veterinario: 4 }, 'administrador')
    expect(res.status).toBe(201)
    expect(consultasQue(/INSERT INTO veterinario_carnetvacunas/)[0][1]).toEqual([4, 33])
  })
})

describe('RF05 · Historial de vacunas con el profesional asociado', () => {
  test('permite consultar el historial con el profesional, ordenado por fecha de aplicación', async () => {
    const historial = [{ ID_carnetVacunas: 31, Lote: 'R-2026', ID_veterinario: 9, Nombre_profesional: 'Dra. Ana' }]
    mockDb([[/FROM carnetvacunas cv/, historial]])
    const res = await request(app).get('/api/vacunas/mascota/2').set(auth('cliente', 5))
    const [sql] = consultasQue(/FROM carnetvacunas cv/)[0]
    expect(sql).toContain('Nombre_profesional')
    expect(sql).toContain('ORDER BY cv.Fecha_aplicacion DESC')
    expect(res.status).toBe(200)
    expect(res.body).toEqual(historial)
  })

  test('un rol desconocido no puede ver el historial (403)', async () => {
    mockDb([[/FROM carnetvacunas cv/, []]])
    expect((await request(app).get('/api/vacunas/mascota/2').set(auth('sin-rol'))).status).toBe(403)
  })
})
