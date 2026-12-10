// RF-010 · Agendar cita en línea — rol VETERINARIO
// El veterinario no agenda: aparece en la lista de agendamiento (con su perfil completo) y la cita
// llega a su agenda como "Pendiente" para que la confirme (RF-011).
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('@backend/src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn() }))
jest.mock('@backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))
const mockSync = { sincronizarCita: jest.fn(), quitar: jest.fn() }
jest.mock('@backend/src/services/notification-sync', () => () => mockSync)

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { crearEventoCalendar } = require('@backend/src/services/google-calendar.service')
const { auth, mockDb, consultasQue, huboEscrituras, congelarFecha, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

beforeAll(congelarFecha)
afterAll(() => jest.useRealTimers())
beforeEach(() => {
  crearEventoCalendar.mockResolvedValue('evt-1')
  mockSync.sincronizarCita.mockResolvedValue({})
})

const CITA = { ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5, Fecha: '2026-12-01', Hora: '09:00', Motivo: 'Control' }
const MASCOTA_DEL_USUARIO_1 = [/FROM mascota m\s+JOIN cliente c/, [{ ID_cliente: 2, ID_usuario: 1 }]]
const HORARIO_LIBRE = [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []]
const INSERTAR_OK = [/INSERT INTO cita/, { insertId: 99 }]

describe('RF-010 · Veterinario · no agenda citas', () => {
  test('POST /citas con sesión de veterinario responde 403 y no inserta nada', async () => {
    mockDb([PERFIL_VET, MASCOTA_DEL_USUARIO_1, HORARIO_LIBRE, INSERTAR_OK, TODO_VACIO])
    const res = await request(app).post('/api/citas').set(auth('veterinario', 7)).send(CITA)
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/veterinarios no pueden agendar/i)
    expect(huboEscrituras()).toBe(false)
  })
})

describe('RF-010 · Veterinario · aparece en la lista de agendamiento y recibe la cita', () => {
  test('la lista de veterinarios (con cargo y especialidad) la ve cualquier usuario con sesión', async () => {
    mockDb([[/FROM veterinario v JOIN usuario u/, [{ ID_veterinario: 5, Cargo: 'Veterinario', Especialidad: 'Nutrición', Nombre: 'Dr. Pérez' }]]])
    const res = await request(app).get('/api/veterinarios').set(auth('cliente', 1))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ ID_veterinario: 5, Especialidad: 'Nutrición' })
  })

  test('la cita que reserva un cliente queda asignada a ese veterinario y sin estado propio (la BD la deja "Pendiente")', async () => {
    mockDb([MASCOTA_DEL_USUARIO_1, HORARIO_LIBRE, INSERTAR_OK, [/UPDATE cita SET Google_Event_ID/, { affectedRows: 1 }]])
    const res = await request(app).post('/api/citas').set(auth('cliente', 1)).send(CITA)
    expect(res.status).toBe(200)
    const [sql, params] = consultasQue(/INSERT INTO cita/)[0]
    expect(sql).not.toMatch(/Estado/)              // el estado inicial lo pone la BD: DEFAULT 'Pendiente'
    expect(params).toContain(5)                    // ID_veterinario
  })

  test('esa cita aparece en SU agenda: GET /citas filtra por el id del veterinario con sesión', async () => {
    mockDb([PERFIL_VET, [/FROM cita ci\s+JOIN mascota m/, [{ ID_cita: 99, ID_veterinario: 5, Estado: 'Pendiente', Nombre_mascota: 'Firulais' }]]])
    const res = await request(app).get('/api/citas').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ ID_cita: 99, Estado: 'Pendiente' })
    const [sql, params] = consultasQue(/FROM cita ci/)[0]
    expect(sql).toMatch(/WHERE ci\.ID_veterinario = \?/)
    expect(params).toEqual([5])
  })

  test('puede ver la disponibilidad (horas ocupadas) de su agenda', async () => {
    mockDb([[/SELECT Hora FROM cita WHERE ID_veterinario/, [{ Hora: '09:00:00' }]]])
    const res = await request(app).get('/api/citas/horas-ocupadas?ID_veterinario=5&Fecha=2026-12-01').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body.horasOcupadas).toEqual(['09:00:00'])
  })
})
