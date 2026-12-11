// Cobertura · Citas: casos que faltaban (avisos de cancelación, errores de BD y de sincronización).
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))
const mockSync = { sincronizarCita: jest.fn(), quitar: jest.fn() }
jest.mock('../../../backend/src/services/notification-sync', () => () => mockSync)

const request = require('supertest')
const app = require('../helpers/app')
const { crearNotificacionAutomatica } = require('../../../backend/src/services/notification.service')
const { auth, mockDb, consultasQue, falla, congelarFecha } = require('../helpers/pruebas')

const esperar = () => new Promise(r => setImmediate(r))

beforeAll(congelarFecha)            // "hoy" = 25/11/2026, 10:00 a. m. (Colombia)
afterAll(() => jest.useRealTimers())
beforeEach(() => {
  mockSync.sincronizarCita.mockResolvedValue({})
  mockSync.quitar.mockResolvedValue({})
  crearNotificacionAutomatica.mockResolvedValue({ success: true })
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

const CITA = { ID_cita: 44, ID_cliente: 20, ID_usuario_cliente: 2, ID_mascota: 7, ID_servicio: 3, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00', Estado: 'Pendiente' }
const BUSCAR = (cita = CITA) => [/FROM cita ci\s+JOIN cliente c ON ci.ID_cliente = c.ID_cliente\s+WHERE ci.ID_cita/, [cita]]
const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
const LIBRE = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []]
const AVISO_VET = (filas) => [/FROM veterinario v\s+JOIN mascota m/, filas]
const ADMIN = auth('administrador', 1)

describe('PUT /api/citas/:id', () => {
  test('rechaza un estado que no existe (400)', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Estado: 'Archivada' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/Estado no valido/)
    expect(consultasQue(/UPDATE cita/)).toHaveLength(0)
  })

  test('el admin cancela: se actualiza y se avisa al veterinario', async () => {
    mockDb([BUSCAR(), UPDATE_OK, AVISO_VET([{ ID_usuario: 30, Nombre_mascota: 'Rex' }])])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Estado: 'Cancelada' })
    expect(res.status).toBe(200)
    await esperar()
    expect(mockSync.sincronizarCita).toHaveBeenCalledWith(44)
    expect(crearNotificacionAutomatica).toHaveBeenCalledWith(30, 'Cita cancelada: Rex el 2026-12-30 a las 10:00.', 'cita', 'Sistema')
  })

  test('el aviso usa "una mascota" y la hora original si no se pueden normalizar', async () => {
    mockDb([BUSCAR({ ...CITA, Hora: 'tarde' }), UPDATE_OK, AVISO_VET([{ ID_usuario: 30, Nombre_mascota: null }])])
    await request(app).patch('/api/citas/44').set(ADMIN).send({ Estado: 'Cancelada' })
    await esperar()
    expect(crearNotificacionAutomatica).toHaveBeenCalledWith(30, 'Cita cancelada: una mascota el 2026-12-30 a las tarde.', 'cita', 'Sistema')
  })

  test('si no se encuentra el veterinario, no se envía aviso', async () => {
    mockDb([BUSCAR(), UPDATE_OK, AVISO_VET([])])
    await request(app).put('/api/citas/44').set(ADMIN).send({ Estado: 'Cancelada' })
    await esperar()
    expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
  })

  test('si falla el aviso, la cancelación igual responde bien', async () => {
    mockDb([BUSCAR(), UPDATE_OK, AVISO_VET([{ ID_usuario: 30, Nombre_mascota: 'Rex' }])])
    crearNotificacionAutomatica.mockRejectedValueOnce(new Error('sin notificar'))
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Estado: 'Cancelada' })
    await esperar()
    expect(res.status).toBe(200)
    expect(console.error).toHaveBeenCalledWith('Error notificando cancelacion de cita:', 'sin notificar')
  })

  test('si falla la sincronización de notificaciones, la cita se actualiza igual', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    mockSync.sincronizarCita.mockRejectedValueOnce(new Error('sync'))
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Motivo: 'Control' })
    expect(res.status).toBe(200)
    expect(console.error).toHaveBeenCalledWith('Sync notificacion cita:', 'sync')
  })

  test.each([
    ['23505', 409, /ya tiene una cita/],
    ['23503', 400, /no existe/],
    [undefined, 500, /BD caída/]
  ])('error de la BD con código %s → %i', async (code, status, mensaje) => {
    mockDb([BUSCAR(), [/UPDATE cita SET/, (p, cb) => cb(Object.assign(new Error('BD caída'), { code }))]])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Motivo: 'x' })
    expect(res.status).toBe(status)
    expect(res.body.error).toMatch(mensaje)
  })

  test('reprogramar a un horario ocupado responde 409', async () => {
    mockDb([BUSCAR(), [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, [{ ID_cita: 99, Hora: '11:00:00' }]], UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Hora: '11:00' })
    expect(res.status).toBe(409)
  })

  test('reactivar una cita cancelada revisa que el horario siga libre', async () => {
    mockDb([BUSCAR({ ...CITA, Estado: 'Cancelada' }), LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Estado: 'Pendiente' })
    expect(res.status).toBe(200)
    expect(consultasQue(/SELECT ID_cita, Hora FROM cita/)).toHaveLength(1)
  })

  test('el veterinario cancela su cita: no se le avisa a sí mismo', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 6 }]], BUSCAR(), UPDATE_OK, AVISO_VET([{ ID_usuario: 30, Nombre_mascota: 'Rex' }])])
    const res = await request(app).put('/api/citas/44').set(auth('veterinario', 3)).send({ Estado: 'Cancelada' })
    expect(res.status).toBe(200)
    await esperar()
    expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
  })

  test('el veterinario no puede reasignar la cita a otro profesional', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 6 }]], BUSCAR(), LIBRE, UPDATE_OK])
    await request(app).put('/api/citas/44').set(auth('veterinario', 3)).send({ ID_veterinario: 9, Motivo: 'm' })
    expect(consultasQue(/UPDATE cita SET/)[0][1][1]).toBe(6)
  })

  test('hora que no se puede interpretar al reprogramar la fecha → 400', async () => {
    mockDb([BUSCAR({ ...CITA, Hora: 'tarde' }), UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Fecha: '2026-12-29' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/hora de la cita no es valida/)
  })

  test('hora fuera del horario de atención → 400', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Hora: '12:00' })
    expect(res.status).toBe(400)
  })

  test('hoy a una hora que ya pasó → 400', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(ADMIN).send({ Fecha: '2026-11-25', Hora: '08:00' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/ya pasó/)
  })

  test('404 si la cita no existe', async () => {
    mockDb([[/FROM cita ci\s+JOIN cliente/, []]])
    expect((await request(app).put('/api/citas/44').set(ADMIN).send({})).status).toBe(404)
  })
})

describe('PATCH /api/citas/:id', () => {
  test('el admin cambia observaciones y estado a la vez, y se avisa al cancelar', async () => {
    mockDb([BUSCAR(), UPDATE_OK, AVISO_VET([{ ID_usuario: 30, Nombre_mascota: 'Rex' }])])
    const res = await request(app).patch('/api/citas/44').set(ADMIN).send({ Estado: 'cancelada', Observaciones: 'no vino' })
    expect(res.status).toBe(200)
    await esperar()
    expect(consultasQue(/UPDATE cita SET/)[0][0]).toBe('UPDATE cita SET Estado=?, Observaciones=? WHERE ID_cita=?')
    expect(crearNotificacionAutomatica).toHaveBeenCalledTimes(1)
  })

  test('solo observaciones', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    await request(app).patch('/api/citas/44').set(ADMIN).send({ Observaciones: 'ok' })
    expect(consultasQue(/UPDATE cita SET/)[0][0]).toBe('UPDATE cita SET Observaciones=? WHERE ID_cita=?')
  })

  test('400 sin campos o con campos no permitidos', async () => {
    expect((await request(app).patch('/api/citas/44').set(ADMIN).send({})).status).toBe(400)
    const extra = await request(app).patch('/api/citas/44').set(ADMIN).send({ Fecha: '2026-12-01' })
    expect(extra.status).toBe(400)
    expect(extra.body.error).toMatch(/Campo no permitido/)
  })

  test('400 con un estado que no existe', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    expect((await request(app).patch('/api/citas/44').set(ADMIN).send({ Estado: 'zzz' })).status).toBe(400)
  })

  test('404 si la cita no existe', async () => {
    mockDb([[/FROM cita ci\s+JOIN cliente/, []]])
    expect((await request(app).patch('/api/citas/44').set(ADMIN).send({ Estado: 'Confirmada' })).status).toBe(404)
  })

  test('el cliente no puede cancelar una cita que ya estaba completada (409)', async () => {
    mockDb([BUSCAR({ ...CITA, Estado: 'Completada' }), UPDATE_OK])
    const res = await request(app).patch('/api/citas/44').set(auth('cliente', 2)).send({ Estado: 'Cancelada' })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/completada/)
  })

  test('el cliente no puede cancelar una cita sin estado cuyo horario ya pasó (400)', async () => {
    mockDb([BUSCAR({ ...CITA, Estado: null, Fecha: '2026-11-01' }), UPDATE_OK])
    const res = await request(app).patch('/api/citas/44').set(auth('cliente', 2)).send({ Estado: 'Cancelada' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/ya paso/)
  })

  test('si falla la sincronización, igual responde bien', async () => {
    mockDb([BUSCAR(), UPDATE_OK])
    mockSync.sincronizarCita.mockRejectedValueOnce(new Error('sync'))
    expect((await request(app).patch('/api/citas/44').set(ADMIN).send({ Observaciones: 'x' })).status).toBe(200)
  })

  test('el veterinario cancela: no se envía aviso', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 6 }]], BUSCAR(), UPDATE_OK])
    await request(app).patch('/api/citas/44').set(auth('veterinario', 3)).send({ Estado: 'Cancelada' })
    await esperar()
    expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
  })

  test('error de la BD → 500', async () => {
    mockDb([BUSCAR(), [/UPDATE cita SET/, falla('BD caída')]])
    expect((await request(app).patch('/api/citas/44').set(ADMIN).send({ Observaciones: 'x' })).status).toBe(500)
  })
})

describe('DELETE /api/citas/:id', () => {
  test('elimina la cita y su notificación', async () => {
    mockDb([[/DELETE FROM cita/, {}]])
    const res = await request(app).delete('/api/citas/44').set(ADMIN)
    expect(res.body).toEqual({ message: 'Cita eliminada' })
    expect(mockSync.quitar).toHaveBeenCalledWith('cita', '44')
  })

  test('si falla quitar la notificación, igual elimina', async () => {
    mockDb([[/DELETE FROM cita/, {}]])
    mockSync.quitar.mockRejectedValueOnce(new Error('sync'))
    expect((await request(app).delete('/api/citas/44').set(ADMIN)).status).toBe(200)
  })

  test('error de la BD → 500', async () => {
    mockDb([[/DELETE FROM cita/, falla('x')]])
    expect((await request(app).delete('/api/citas/44').set(ADMIN)).status).toBe(500)
  })
})
