jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))
const mockSincronizarCita = jest.fn()
jest.mock('../../../backend/src/services/notification-sync', () => () => ({
  sincronizarCita: (...args) => mockSincronizarCita(...args),
  quitar: jest.fn().mockResolvedValue({})
}))

const request = require('supertest')
const jwt = require('jsonwebtoken')
const db = require('../../../backend/src/config/database')
const { crearEventoCalendar } = require('../../../backend/src/services/google-calendar.service')
const { crearNotificacionAutomatica } = require('../../../backend/src/services/notification.service')
const app = require('../helpers/app')
const { congelarFecha } = require('../helpers/pruebas')

// ---------- Ayudas ----------
const auth = (Rol, ID_usuario = 1) => ({
  Authorization: `Bearer ${jwt.sign({ ID_usuario, Rol }, process.env.JWT_SECRET)}`
})

// Simula la BD: cada regla es [patrón del SQL, respuesta | función(params, cb)]
function mockDb(reglas) {
  db.query.mockImplementation((sql, params, cb) => {
    if (typeof params === 'function') { cb = params; params = [] }
    if (!cb) return // consultas "sin esperar respuesta" (como el UPDATE del evento de Calendar)
    const regla = reglas.find(([patron]) => patron.test(sql))
    if (!regla) return cb(new Error('Consulta no simulada: ' + sql.slice(0, 50)))
    const r = regla[1]
    typeof r === 'function' ? r(params, cb) : cb(null, r)
  })
}

const consultasQue = (patron) => db.query.mock.calls.filter(c => patron.test(c[0]))

const PERFIL_VET = [/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 5, Cargo: 'Veterinario', Especialidad: 'General' }]]
const CITA_OK = { ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5, Fecha: '2026-12-01', Hora: '09:00', Motivo: 'Control' }

// "Hoy" = 25/11/2026, 10:00 a. m. (Colombia): así las fechas de prueba no dependen del día en que se corran
beforeAll(congelarFecha)
afterAll(() => jest.useRealTimers())

beforeEach(() => {
  crearEventoCalendar.mockResolvedValue('evt-123')
  crearNotificacionAutomatica.mockResolvedValue({ success: true, ID_notificacion: 1 })
  mockSincronizarCita.mockResolvedValue({})
})

// ---------- GET /api/citas ----------
describe('GET /api/citas', () => {
  test('401 sin token', async () => {
    expect((await request(app).get('/api/citas')).status).toBe(401)
  })

  test('admin ve todas las citas (sin filtro WHERE)', async () => {
    mockDb([[/FROM cita ci/, [{ ID_cita: 1 }, { ID_cita: 2 }]]])
    const res = await request(app).get('/api/citas').set(auth('administrador'))
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(2)
    expect(consultasQue(/FROM cita ci/)[0][0]).not.toMatch(/WHERE/)
  })

  test('veterinario solo ve las suyas (filtra por su ID_veterinario)', async () => {
    mockDb([PERFIL_VET, [/FROM cita ci/, [{ ID_cita: 1 }]]])
    const res = await request(app).get('/api/citas').set(auth('veterinario'))
    expect(res.status).toBe(200)
    const [sql, params] = consultasQue(/FROM cita ci/)[0]
    expect(sql).toMatch(/WHERE ci\.ID_veterinario = \?/)
    expect(params).toEqual([5])
  })

  test('403 si el veterinario no tiene perfil asociado', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, []]])
    const res = await request(app).get('/api/citas').set(auth('veterinario'))
    expect(res.status).toBe(403)
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[/FROM cita ci/, (p, cb) => cb(new Error('fallo de BD'))]])
    const res = await request(app).get('/api/citas').set(auth('administrador'))
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('fallo de BD')
  })

  test('un cliente solo ve sus propias citas (filtra por su ID_usuario)', async () => {
    mockDb([[/FROM cita ci/, [{ ID_cita: 1 }]]])
    const res = await request(app).get('/api/citas').set(auth('cliente', 7))
    expect(res.status).toBe(200)
    const [sql, params] = consultasQue(/FROM cita ci/)[0]
    expect(sql).toMatch(/WHERE c\.ID_usuario = \?/)
    expect(params).toEqual([7])
  })
})

// ---------- GET /api/citas/horas-ocupadas ----------
describe('GET /api/citas/horas-ocupadas', () => {
  test('400 si faltan parámetros', async () => {
    const res = await request(app).get('/api/citas/horas-ocupadas?ID_veterinario=5').set(auth('cliente'))
    expect(res.status).toBe(400)
  })

  test('devuelve la lista de horas ocupadas', async () => {
    mockDb([[/SELECT Hora FROM cita/, [{ Hora: '09:00:00' }, { Hora: '10:00:00' }]]])
    const res = await request(app)
      .get('/api/citas/horas-ocupadas?ID_veterinario=5&Fecha=2026-12-01').set(auth('cliente'))
    expect(res.status).toBe(200)
    expect(res.body.horasOcupadas).toEqual(['09:00:00', '10:00:00'])
    expect(consultasQue(/SELECT Hora FROM cita/)[0][1]).toEqual(['5', '2026-12-01'])
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[/SELECT Hora FROM cita/, (p, cb) => cb(new Error('fallo'))]])
    const res = await request(app)
      .get('/api/citas/horas-ocupadas?ID_veterinario=5&Fecha=2026-12-01').set(auth('cliente'))
    expect(res.status).toBe(500)
  })
})

// ---------- POST /api/citas ----------
describe('POST /api/citas', () => {
  // La mascota 3 pertenece al usuario 1 (el cliente que inicia sesión en estas pruebas)
  const MASCOTA_DEL_USUARIO_1 = [/FROM mascota m\s+JOIN cliente c/, [{ ID_cliente: 2, ID_usuario: 1 }]]
  const HORARIO_LIBRE = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []]
  const INSERTAR_OK = [/INSERT INTO cita/, { insertId: 99 }]
  const GUARDAR_EVENTO = [/UPDATE cita SET Google_Event_ID/, { affectedRows: 1 }]
  const reglasBase = () => [MASCOTA_DEL_USUARIO_1, HORARIO_LIBRE, INSERTAR_OK, GUARDAR_EVENTO]

  test('409 si el veterinario ya tiene una cita a esa hora (y no inserta)', async () => {
    mockDb([
      MASCOTA_DEL_USUARIO_1,
      [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, [{ ID_cita: 7, Hora: '09:00:00' }]],
      INSERTAR_OK
    ])
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)
    expect(res.status).toBe(409)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('crea la cita, sincroniza la notificación y crea el evento de Calendar', async () => {
    mockDb(reglasBase())
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)

    expect(res.status).toBe(200)
    expect(res.body.ID_cita).toBe(99)
    expect(res.body.googleEventId).toBe('evt-123')
    expect(mockSincronizarCita).toHaveBeenCalledWith(99)
    expect(consultasQue(/Google_Event_ID/)[0][1]).toEqual(['evt-123', 99])
  })

  test('si Google Calendar falla, la cita igual se crea y se avisa del error', async () => {
    crearEventoCalendar.mockRejectedValue(new Error('sin permisos'))
    mockDb(reglasBase())
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)

    expect(res.status).toBe(200)
    expect(res.body.ID_cita).toBe(99)
    expect(res.body.calendarError).toBe('sin permisos')
    expect(res.body).not.toHaveProperty('googleEventId')
  })

  test('si la notificación falla, la cita igual se crea', async () => {
    mockSincronizarCita.mockRejectedValue(new Error('fallo notif'))
    mockDb(reglasBase())
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)
    expect(res.status).toBe(200)
    expect(res.body.ID_cita).toBe(99)
  })

  test('404 si la mascota no existe o está inactiva (y no inserta)', async () => {
    mockDb([[/FROM mascota m\s+JOIN cliente c/, []], INSERTAR_OK])
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)
    expect(res.status).toBe(404)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('403 si el cliente intenta agendar para la mascota de otro (y no inserta)', async () => {
    mockDb([[/FROM mascota m\s+JOIN cliente c/, [{ ID_cliente: 9, ID_usuario: 55 }]], INSERTAR_OK])
    const res = await request(app).post('/api/citas').set(auth('cliente', 1)).send(CITA_OK)
    expect(res.status).toBe(403)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('403 si quien agenda es un veterinario', async () => {
    mockDb([PERFIL_VET, ...reglasBase()])
    const res = await request(app).post('/api/citas').set(auth('veterinario')).send(CITA_OK)
    expect(res.status).toBe(403)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('400 si faltan datos de la cita (y no inserta)', async () => {
    mockDb(reglasBase())
    const res = await request(app).post('/api/citas').set(auth('cliente')).send({ ID_mascota: 3 })
    expect(res.status).toBe(400)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('400 si la fecha ya pasó (y no inserta)', async () => {
    mockDb(reglasBase())
    const res = await request(app).post('/api/citas').set(auth('cliente')).send({ ...CITA_OK, Fecha: '2026-11-01' })
    expect(res.status).toBe(400)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('500 si falla la verificación de horario', async () => {
    mockDb([MASCOTA_DEL_USUARIO_1, [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, (p, cb) => cb(new Error('fallo check'))]])
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)
    expect(res.status).toBe(500)
  })

  test('500 si falla el INSERT', async () => {
    mockDb([
      MASCOTA_DEL_USUARIO_1,
      HORARIO_LIBRE,
      [/INSERT INTO cita/, (p, cb) => cb(new Error('fallo insert'))]
    ])
    const res = await request(app).post('/api/citas').set(auth('cliente')).send(CITA_OK)
    expect(res.status).toBe(500)
    expect(crearEventoCalendar).not.toHaveBeenCalled()
  })
})

// ---------- PUT /api/citas/:id ----------
describe('PUT /api/citas/:id', () => {
  const CITA_3 = { ID_cita: 3, ID_cliente: 2, ID_usuario_cliente: 1, ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5, Fecha: '2026-12-01', Hora: '09:00', Estado: 'Pendiente' }
  const BUSCAR_CITA = (filas = [CITA_3]) => [/FROM cita ci\s+JOIN cliente c ON ci\.ID_cliente = c\.ID_cliente\s+WHERE ci\.ID_cita/, filas]
  const HORARIO_LIBRE = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []]
  const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
  const cambios = { ID_servicio: 4, ID_veterinario: 5, Fecha: '2026-12-02', Hora: '11:00', Motivo: 'Control', Observaciones: 'Ok' }

  test('admin actualiza cualquier cita', async () => {
    mockDb([BUSCAR_CITA(), HORARIO_LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/3').set(auth('administrador')).send(cambios)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Cita actualizada' })
    expect(consultasQue(/UPDATE cita SET/)[0][1])
      .toEqual([4, 5, '2026-12-02', '11:00', 'Control', 'Ok', 'Pendiente', 3])
  })

  test('veterinario actualiza una cita suya', async () => {
    mockDb([PERFIL_VET, BUSCAR_CITA(), HORARIO_LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/3').set(auth('veterinario')).send(cambios)
    expect(res.status).toBe(200)
  })

  test('403 si el veterinario intenta editar la cita de otro (y no actualiza)', async () => {
    mockDb([PERFIL_VET, BUSCAR_CITA([{ ...CITA_3, ID_veterinario: 6 }]), HORARIO_LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/3').set(auth('veterinario')).send(cambios)
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })

  test('404 si la cita no existe', async () => {
    mockDb([PERFIL_VET, BUSCAR_CITA([])])
    const res = await request(app).put('/api/citas/3').set(auth('veterinario')).send(cambios)
    expect(res.status).toBe(404)
  })

  test('409 si el nuevo horario choca con otra cita del veterinario (y no actualiza)', async () => {
    mockDb([
      BUSCAR_CITA(),
      [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, [{ ID_cita: 8, Hora: '11:00' }]],
      UPDATE_OK
    ])
    const res = await request(app).put('/api/citas/3').set(auth('administrador')).send(cambios)
    expect(res.status).toBe(409)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })

  test('un cliente NO puede editar la cita completa (403, solo puede cancelar)', async () => {
    mockDb([BUSCAR_CITA(), HORARIO_LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/3').set(auth('cliente', 1)).send(cambios)
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })
})

// ---------- PATCH /api/citas/:id ----------
describe('PATCH /api/citas/:id', () => {
  const CITA_3 = { ID_cita: 3, ID_cliente: 2, ID_usuario_cliente: 1, ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5, Fecha: '2026-12-01', Hora: '09:00', Estado: 'Pendiente' }
  const BUSCAR_CITA = (filas = [CITA_3]) => [/FROM cita ci\s+JOIN cliente c ON ci\.ID_cliente = c\.ID_cliente\s+WHERE ci\.ID_cita/, filas]
  const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
  const AVISO_VET = [/FROM veterinario v\s+JOIN mascota m/, []]

  test('400 si el body viene vacío', async () => {
    const res = await request(app).patch('/api/citas/3').set(auth('administrador')).send({})
    expect(res.status).toBe(400)
  })

  test('admin cambia el estado de una cita', async () => {
    mockDb([BUSCAR_CITA(), UPDATE_OK, AVISO_VET])
    const res = await request(app).patch('/api/citas/3').set(auth('administrador')).send({ Estado: 'completada' })
    expect(res.status).toBe(200)
    const [sql, params] = consultasQue(/UPDATE cita SET/)[0]
    expect(sql).toBe('UPDATE cita SET Estado=? WHERE ID_cita=?')
    expect(params).toEqual(['Completada', 3])
  })

  test('403 si el veterinario intenta modificar la cita de otro', async () => {
    mockDb([PERFIL_VET, BUSCAR_CITA([{ ...CITA_3, ID_veterinario: 6 }]), UPDATE_OK])
    const res = await request(app).patch('/api/citas/3').set(auth('veterinario')).send({ Estado: 'cancelada' })
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })

  test('veterinario modifica una cita suya', async () => {
    mockDb([PERFIL_VET, BUSCAR_CITA(), UPDATE_OK])
    const res = await request(app).patch('/api/citas/3').set(auth('veterinario')).send({ Estado: 'completada' })
    expect(res.status).toBe(200)
  })

  test('404 si la cita no existe', async () => {
    mockDb([BUSCAR_CITA([])])
    const res = await request(app).patch('/api/citas/3').set(auth('administrador')).send({ Estado: 'Completada' })
    expect(res.status).toBe(404)
  })

  test('400 si el estado no es válido (y no actualiza)', async () => {
    mockDb([BUSCAR_CITA(), UPDATE_OK])
    const res = await request(app).patch('/api/citas/3').set(auth('administrador')).send({ Estado: 'inventado' })
    expect(res.status).toBe(400)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })

  test('400 si el body trae un campo que no está permitido (y no actualiza)', async () => {
    mockDb([UPDATE_OK])
    const res = await request(app).patch('/api/citas/3').set(auth('administrador'))
      .send({ Estado: 'Cancelada', ID_veterinario: 9 })

    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/ID_veterinario/)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })

  test('400 si el nombre del campo trae SQL (intento de inyección)', async () => {
    mockDb([UPDATE_OK])
    const res = await request(app).patch('/api/citas/3').set(auth('administrador'))
      .send({ "Estado='Completada' --": 'x' })

    expect(res.status).toBe(400)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(0)
  })
})

// ---------- DELETE /api/citas/:id ----------
describe('DELETE /api/citas/:id', () => {
  test('401 sin token', async () => {
    expect((await request(app).delete('/api/citas/3')).status).toBe(401)
  })

  test('403 si no es administrador', async () => {
    const res = await request(app).delete('/api/citas/3').set(auth('cliente'))
    expect(res.status).toBe(403)
    expect(consultasQue(/DELETE FROM cita/)).toHaveLength(0)
  })

  test('admin elimina la cita', async () => {
    mockDb([[/DELETE FROM cita/, { affectedRows: 1 }]])
    const res = await request(app).delete('/api/citas/3').set(auth('administrador'))
    expect(res.status).toBe(200)
    expect(consultasQue(/DELETE FROM cita/)[0][1]).toEqual(['3'])
  })
})
