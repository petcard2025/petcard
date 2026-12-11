// RF15 - Roles y permisos en la gestión de citas (pruebas de Diego)
// POST /api/citas: el cliente solo agenda para SUS mascotas, el cliente de la cita se toma de la mascota
// (nunca del navegador) y no se permiten cruces de horario con otra cita activa del veterinario.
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
const { crearEventoCalendar } = require('../../../backend/src/services/google-calendar.service')
const { auth, mockDb, consultasQue, congelarFecha } = require('../helpers/pruebas')

beforeAll(congelarFecha)            // "hoy" = 25/11/2026, 10:00 a. m. (Colombia)
afterAll(() => jest.useRealTimers())
beforeEach(() => crearEventoCalendar.mockResolvedValue('event-1'))

const CITA = { ID_mascota: 7, ID_servicio: 3, ID_veterinario: 6, Fecha: '2026-12-30', Hora: '10:00', Motivo: 'Control' }
// La mascota 7 es del cliente 20, cuyo usuario es el 2
const MASCOTA_PROPIA = [/FROM mascota m\s+JOIN cliente c/, [{ ID_cliente: 20, ID_usuario: 2 }]]
const MASCOTA_AJENA = [/FROM mascota m\s+JOIN cliente c/, [{ ID_cliente: 21, ID_usuario: 99 }]]
const HORARIO_LIBRE = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []]
const HORARIO_OCUPADO = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, [{ ID_cita: 9, Hora: '10:00' }]]
const INSERTAR_OK = [/INSERT INTO cita/, { insertId: 44 }]
const GUARDAR_EVENTO = [/UPDATE cita SET Google_Event_ID/, { affectedRows: 1 }]
const agendar = (cuerpo = CITA, rol = 'cliente', idUsuario = 2) =>
  request(app).post('/api/citas').set(auth(rol, idUsuario)).send(cuerpo)

describe('RF15 · Reserva de citas según el rol (POST /api/citas)', () => {
  test('el cliente crea una cita para una mascota propia (el ID_cliente sale de la mascota)', async () => {
    mockDb([MASCOTA_PROPIA, HORARIO_LIBRE, INSERTAR_OK, GUARDAR_EVENTO])
    const res = await agendar({ ...CITA, ID_cliente: 999 })   // intenta colarse como otro cliente
    expect(res.status).toBe(200)
    expect(consultasQue(/INSERT INTO cita/)[0][1][0]).toBe(20)
    expect(res.body).toMatchObject({ ID_cita: 44, ID_cliente: 20 })
    expect(crearEventoCalendar).toHaveBeenCalledTimes(1)
  })

  test('rechaza la cita si ya existe un horario activo para el veterinario (409, sin insertar)', async () => {
    mockDb([MASCOTA_PROPIA, HORARIO_OCUPADO, INSERTAR_OK])
    const res = await agendar()
    expect(res.status).toBe(409)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('las citas canceladas no ocupan el horario', async () => {
    mockDb([MASCOTA_PROPIA, HORARIO_LIBRE, INSERTAR_OK, GUARDAR_EVENTO])
    await agendar()
    const [sql] = consultasQue(/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/)[0]
    expect(sql).toMatch(/Estado <> 'Cancelada'/)
  })

  test('el cliente no agenda una mascota que pertenece a otra cuenta (403)', async () => {
    mockDb([MASCOTA_AJENA, HORARIO_LIBRE, INSERTAR_OK])
    const res = await agendar()
    expect(res.status).toBe(403)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })

  test('el administrador puede agendar para cualquier mascota', async () => {
    mockDb([MASCOTA_AJENA, HORARIO_LIBRE, INSERTAR_OK, GUARDAR_EVENTO])
    const res = await agendar(CITA, 'administrador', 1)
    expect(res.status).toBe(200)
    expect(consultasQue(/INSERT INTO cita/)[0][1][0]).toBe(21)
  })

  test('el veterinario no agenda citas (403)', async () => {
    mockDb([MASCOTA_PROPIA, HORARIO_LIBRE, INSERTAR_OK])
    expect((await agendar(CITA, 'veterinario', 3)).status).toBe(403)
    expect(consultasQue(/INSERT INTO cita/)).toHaveLength(0)
  })
})
