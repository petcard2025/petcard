// RF15 - Roles y permisos en la gestión de citas (pruebas de Diego)
// Modificar o cancelar una cita: el cliente solo cancela las suyas, el veterinario solo toca
// las asignadas a él y el administrador puede reprogramar cualquiera (comprobando el horario).
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))
jest.mock('../../../backend/src/services/notification-sync', () => () => ({
  sincronizarCita: jest.fn().mockResolvedValue({}),
  quitar: jest.fn().mockResolvedValue({})
}))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, congelarFecha } = require('../helpers/pruebas')

beforeAll(congelarFecha)            // "hoy" = 25/11/2026, 10:00 a. m. (Colombia)
afterAll(() => jest.useRealTimers())

// Cita 44: del cliente cuyo usuario es el 2, asignada al veterinario 6
const CITA_44 = { ID_cita: 44, ID_cliente: 20, ID_usuario_cliente: 2, ID_mascota: 7, ID_servicio: 3, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00', Estado: 'Pendiente' }
const BUSCAR_CITA = (cita = CITA_44) => [/FROM cita ci\s+JOIN cliente c ON ci.ID_cliente = c.ID_cliente\s+WHERE ci.ID_cita/, [cita]]
const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
const HORARIO_LIBRE = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []]
const AVISO_VET = [/FROM veterinario v\s+JOIN mascota m/, []]
const PERFIL_VET = (id) => [/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: id }]]

describe('RF15 · El cliente solo gestiona sus propias citas', () => {
  test('cancela su cita y queda marcada como "Cancelada"', async () => {
    mockDb([BUSCAR_CITA(), UPDATE_OK, AVISO_VET])
    const res = await request(app).patch('/api/citas/44').set(auth('cliente', 2)).send({ Estado: 'cancelada' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Cita actualizada parcialmente' })
    const [sql, params] = consultasQue(/UPDATE cita SET/)[0]
    expect(sql).toBe('UPDATE cita SET Estado=? WHERE ID_cita=?')
    expect(params).toEqual(['Cancelada', 44])
  })

  test('no puede cancelar ni modificar una cita ajena (403, sin UPDATE)', async () => {
    mockDb([BUSCAR_CITA({ ...CITA_44, ID_usuario_cliente: 21 }), UPDATE_OK])
    const res = await request(app).patch('/api/citas/44').set(auth('cliente', 2)).send({ Estado: 'Cancelada' })
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE cita/)).toHaveLength(0)
  })

  test('no puede editar la cita completa con PUT (solo cancelar)', async () => {
    mockDb([BUSCAR_CITA(), HORARIO_LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(auth('cliente', 2)).send({ Fecha: '2026-12-29', Hora: '11:00' })
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE cita/)).toHaveLength(0)
  })

  test.todo('Diego: el cliente debería poder reprogramar (Fecha/Hora/Motivo) su propia cita con PATCH — en esta versión el cliente solo puede cancelar')
})

describe('RF15 · El veterinario solo gestiona las citas asignadas a él', () => {
  test('no modifica citas asignadas a otro profesional (403, solo se consultó)', async () => {
    mockDb([PERFIL_VET(8), BUSCAR_CITA(), UPDATE_OK])
    const res = await request(app).patch('/api/citas/44').set(auth('veterinario', 3)).send({ Estado: 'Completada' })
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE cita/)).toHaveLength(0)
  })

  test('sí modifica una cita suya', async () => {
    mockDb([PERFIL_VET(6), BUSCAR_CITA(), UPDATE_OK])
    const res = await request(app).patch('/api/citas/44').set(auth('veterinario', 3)).send({ Estado: 'Completada' })
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)[0][1]).toEqual(['Completada', 44])
  })
})

describe('RF15 · El administrador gestiona cualquier cita', () => {
  test('reprograma cualquier cita, comprobando que el nuevo horario esté libre', async () => {
    mockDb([BUSCAR_CITA(), HORARIO_LIBRE, UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(auth('administrador'))
      .send({ Fecha: '2026-12-29', Hora: '11:00', ID_veterinario: 9 })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Cita actualizada' })
    // se revisó la agenda del NUEVO veterinario en la NUEVA fecha
    expect(consultasQue(/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/)[0][1]).toEqual([9, '2026-12-29'])
    const params = consultasQue(/UPDATE cita SET/)[0][1]
    expect(params).toEqual([3, 9, '2026-12-29', '11:00', undefined, undefined, 'Pendiente', 44])
  })

  test('no reprograma si el nuevo horario ya está ocupado (409)', async () => {
    mockDb([BUSCAR_CITA(), [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, [{ ID_cita: 50, Hora: '11:00' }]], UPDATE_OK])
    const res = await request(app).put('/api/citas/44').set(auth('administrador')).send({ Fecha: '2026-12-29', Hora: '11:00' })
    expect(res.status).toBe(409)
    expect(consultasQue(/UPDATE cita/)).toHaveLength(0)
  })

  test('DELETE /api/citas/:id es solo del administrador (el cliente cancela con PATCH)', async () => {
    mockDb([[/DELETE FROM cita/, { affectedRows: 1 }]])
    expect((await request(app).delete('/api/citas/44').set(auth('cliente', 2))).status).toBe(403)
    expect(consultasQue(/DELETE FROM cita/)).toHaveLength(0)
    expect((await request(app).delete('/api/citas/44').set(auth('administrador'))).status).toBe(200)
  })

  test.todo('Diego: DELETE /api/citas/:id debería CANCELAR la cita (no borrarla) y permitirlo al dueño y al veterinario asignado — en esta versión cancelar se hace con PATCH y DELETE borra (solo admin)')
})
