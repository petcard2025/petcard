// RF-012 · Carnet digital de vacunas — rol VETERINARIO
// Registra las vacunas aplicadas y programadas de CUALQUIER mascota y consulta su historial;
// el registro queda asociado al veterinario que lo hizo.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('@backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { crearNotificacionAutomatica } = require('@backend/src/services/notification.service')
const { auth, mockDb, consultasQue, brecha } = require('@pruebas/helpers/pruebas')

const VACUNA = {
  ID_mascota: 3, ID_servicio: 2, Nombre_vacuna: 'Rabia', Laboratorio: 'Zoetis', Lote: 'L-123',
  Fecha_aplicacion: '2026-11-01', Proxima_dosis: '2027-11-01', Estado: 'Aplicada', Observaciones: 'Sin reacciones'
}
const INSERTAR_OK = [/INSERT INTO carnetvacunas/, { insertId: 60 }]
const DUENO = [/SELECT c\.ID_usuario, m\.Nombre AS Nombre_mascota/, [{ ID_usuario: 1, Nombre_mascota: 'Firulais' }]]
const seInserto = () => consultasQue(/INSERT INTO carnetvacunas/).length > 0

const registrar = (cambios = {}) => request(app).post('/api/vacunas').set(auth('veterinario', 7)).send({ ...VACUNA, ...cambios })

describe('RF-012 · Veterinario · registra vacunas en cualquier mascota', () => {
  beforeEach(() => mockDb([INSERTAR_OK, DUENO]))

  test('registra una vacuna aplicada con nombre, lote, fechas y estado', async () => {
    const res = await registrar()
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ID_carnetVacunas: 60, ID_mascota: 3, Nombre_vacuna: 'Rabia', Estado: 'Aplicada' })
    expect(consultasQue(/INSERT INTO carnetvacunas/)[0][1]).toEqual([3, 2, 'Rabia', 'L-123', '2026-11-01', '2027-11-01', 'Aplicada', 'Sin reacciones'])
  })

  test('puede registrar una vacuna programada (estado Pendiente) con próxima dosis', async () => {
    const res = await registrar({ Estado: 'Pendiente', Fecha_aplicacion: '2026-11-01', Proxima_dosis: '2026-12-15' })
    expect(res.status).toBe(200)
  })

  test('no necesita ser el dueño: la mascota puede ser de cualquier cliente', async () => {
    const res = await registrar({ ID_mascota: 999 })
    expect(res.status).toBe(200)
    expect(consultasQue(/INSERT INTO carnetvacunas/)[0][1][0]).toBe(999)
  })

  test('el dueño de la mascota recibe una notificación de la vacuna registrada', async () => {
    await registrar()
    await new Promise(r => setImmediate(r))
    expect(crearNotificacionAutomatica).toHaveBeenCalledWith(1, expect.stringContaining('Rabia'), 'vacuna', 'Sistema')
  })

  test('sin token responde 401 y no inserta', async () => {
    const res = await request(app).post('/api/vacunas').send(VACUNA)
    expect(res.status).toBe(401)
    expect(seInserto()).toBe(false)
  })
})

describe('RF-012 · Veterinario · consulta el historial de vacunación', () => {
  test('GET /vacunas/mascota/:id devuelve solo las vacunas de esa mascota', async () => {
    mockDb([[/SELECT \* FROM carnetvacunas WHERE ID_mascota/, [{ ID_carnetVacunas: 60, Nombre_vacuna: 'Rabia', Lote: 'L-123', Proxima_dosis: '2027-11-01', Estado: 'Aplicada' }]]])
    const res = await request(app).get('/api/vacunas/mascota/3').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ Nombre_vacuna: 'Rabia', Estado: 'Aplicada' })
    expect(consultasQue(/FROM carnetvacunas WHERE ID_mascota/)[0][1]).toEqual(['3'])
  })

  test('GET /vacunas lista todo el carnet con el nombre de la mascota y del servicio', async () => {
    mockDb([[/FROM carnetvacunas cv\s+JOIN mascota m/, [{ ID_carnetVacunas: 60, Nombre_mascota: 'Firulais', Nombre_servicio: 'Vacunación' }]]])
    const res = await request(app).get('/api/vacunas').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ Nombre_mascota: 'Firulais', Nombre_servicio: 'Vacunación' })
  })
})

describe('RF-012 · Veterinario · lo que el documento exige y el backend aún no cumple', () => {
  beforeEach(() => mockDb([INSERTAR_OK, DUENO]))

  brecha('el registro queda asociado al veterinario que lo hizo (hoy el INSERT no guarda ningún veterinario)', async () => {
    await registrar()
    const [sql, params] = consultasQue(/INSERT INTO carnetvacunas/)[0]
    expect(sql).toMatch(/ID_veterinario/)
    expect(params).toContain(5)
  })

  brecha('se guarda el laboratorio de la vacuna (hoy el INSERT lo ignora)', async () => {
    await registrar()
    const [sql, params] = consultasQue(/INSERT INTO carnetvacunas/)[0]
    expect(sql).toMatch(/Laboratorio/)
    expect(params).toContain('Zoetis')
  })

  brecha('el nombre de la vacuna es obligatorio (hoy se inserta sin nombre)', async () => {
    const res = await registrar({ Nombre_vacuna: '' })
    expect(res.status).toBe(400)
    expect(seInserto()).toBe(false)
  })
})
