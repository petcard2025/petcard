// RF15 - Roles y permisos en la gestión de citas (pruebas de Diego)
// GET /api/citas: el cliente solo ve sus propias citas, el veterinario solo las que tiene asignadas
// y el administrador ve todas.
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
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const LISTA = /FROM cita ci[\s\S]*ORDER BY/
const consultar = (rol, idUsuario) => request(app).get('/api/citas').set(auth(rol, idUsuario))

describe('RF15 · Cada rol consulta solo las citas que le corresponden (GET /api/citas)', () => {
  test('401 sin token', async () => {
    expect((await request(app).get('/api/citas')).status).toBe(401)
  })

  test('el cliente consulta solo sus propias citas (filtra por su ID_usuario)', async () => {
    const propias = [{ ID_cita: 4 }]
    mockDb([[LISTA, propias]])
    const res = await consultar('cliente', 20)
    const [sql, params] = consultasQue(LISTA)[0]
    expect(sql).toContain('WHERE c.ID_usuario = ?')
    expect(params).toEqual([20])
    expect(res.status).toBe(200)
    expect(res.body).toEqual(propias)
  })

  test('el veterinario consulta solo las citas asignadas a él', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 6 }]], [LISTA, []]])
    const res = await consultar('veterinario', 3)
    const [sql, params] = consultasQue(LISTA)[0]
    expect(sql).toContain('WHERE ci.ID_veterinario = ?')
    expect(params).toEqual([6])
    expect(res.status).toBe(200)
  })

  test('el administrador consulta todas las citas (sin filtro)', async () => {
    mockDb([[LISTA, [{ ID_cita: 1 }, { ID_cita: 2 }]]])
    const res = await consultar('administrador')
    const [sql, params] = consultasQue(LISTA)[0]
    expect(sql).not.toContain('WHERE')
    expect(params).toEqual([])
    expect(res.body).toHaveLength(2)
  })

  test('un veterinario sin perfil de veterinario no ve ninguna agenda (403)', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, []], [LISTA, [{ ID_cita: 1 }]]])
    expect((await consultar('veterinario', 3)).status).toBe(403)
    expect(consultasQue(LISTA)).toHaveLength(0)
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[LISTA, falla('fallo')]])
    expect((await consultar('administrador')).status).toBe(500)
  })
})
