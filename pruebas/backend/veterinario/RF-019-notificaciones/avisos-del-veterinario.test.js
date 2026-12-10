// RF-019 · Notificaciones automáticas — rol VETERINARIO
// Recibe el aviso de las citas que tiene asignadas; al confirmar una cita dispara el aviso al cliente
// (correo, y SMS si hay mensajería). Si el envío falla, la operación se guarda igual y el error queda en el registro.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
const mockEnviarCorreo = jest.fn()
jest.mock('nodemailer', () => ({ createTransport: () => ({ verify: jest.fn(), sendMail: mockEnviarCorreo }) }))
jest.mock('@backend/src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn() }))
jest.mock('@backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))
const mockSync = { sincronizarCita: jest.fn(), quitar: jest.fn() }
jest.mock('@backend/src/services/notification-sync', () => () => mockSync)

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { crearNotificacionAutomatica } = require('@backend/src/services/notification.service')
const { crearEventoCalendar } = require('@backend/src/services/google-calendar.service')
const { auth, mockDb, consultasQue, congelarFecha, brecha, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

beforeAll(congelarFecha)            // "hoy" = 25/11/2026, 10:00 a. m. (Colombia)
afterAll(() => jest.useRealTimers())
beforeEach(() => {
  mockSync.sincronizarCita.mockResolvedValue({})
  crearEventoCalendar.mockResolvedValue('evt-1')
})

const cita = (cambios = {}) => [/FROM cita ci\s+JOIN cliente c ON ci\.ID_cliente = c\.ID_cliente\s+WHERE ci\.ID_cita = \?/, [{
  ID_cita: 10, ID_cliente: 2, ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5,
  Fecha: '2026-12-01', Hora: '09:00:00', Motivo: 'Control', Observaciones: null, Estado: 'Pendiente', ID_usuario_cliente: 1, ...cambios
}]]
const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
const DATOS_VET = [/FROM veterinario v\s+JOIN mascota m ON m\.ID_mascota = \?/, [{ ID_usuario: 7, Nombre_mascota: 'Firulais' }]]
const confirmar = () => request(app).patch('/api/citas/10').set(auth('veterinario', 7)).send({ Estado: 'Confirmada' })

describe('RF-019 · Veterinario · consulta sus avisos', () => {
  test('ve las notificaciones de su usuario', async () => {
    mockDb([[/FROM notificacion WHERE ID_usuario/, [{ ID_notificacion: 1, Mensaje: 'Cita cancelada: Firulais', Tipo: 'cita', Leida: 0 }]]])
    const res = await request(app).get('/api/notificaciones/usuario/7').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0].Mensaje).toMatch(/Cita cancelada/)
    expect(consultasQue(/FROM notificacion WHERE ID_usuario/)[0][1]).toEqual(['7'])
  })

  test('cuando un cliente cancela su cita, el veterinario asignado recibe el aviso', async () => {
    mockDb([cita(), UPDATE_OK, DATOS_VET, TODO_VACIO])
    const res = await request(app).patch('/api/citas/10').set(auth('cliente', 1)).send({ Estado: 'Cancelada' })
    expect(res.status).toBe(200)
    await new Promise(r => setImmediate(r))
    expect(crearNotificacionAutomatica).toHaveBeenCalledWith(7, expect.stringMatching(/Cita cancelada: Firulais/), 'cita', 'Sistema')
  })

  test.todo('recordatorio de las citas asignadas al veterinario antes de su fecha: hoy no existe ningún proceso programado que lo envíe')
})

describe('RF-019 · Veterinario · al confirmar una cita se avisa al cliente', () => {
  test('se genera la notificación de la cita confirmada para el cliente', async () => {
    mockDb([PERFIL_VET, cita(), UPDATE_OK, TODO_VACIO])
    expect((await confirmar()).status).toBe(200)
    expect(mockSync.sincronizarCita).toHaveBeenCalledWith(10)
  })

  test('si falla la notificación, la cita igual queda confirmada y el error se registra en el servidor', async () => {
    mockSync.sincronizarCita.mockRejectedValue(new Error('SMTP caído'))
    const registro = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockDb([PERFIL_VET, cita(), UPDATE_OK, TODO_VACIO])
    const res = await confirmar()
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)).toHaveLength(1)
    expect(registro).toHaveBeenCalledWith(expect.any(String), 'SMTP caído')
    registro.mockRestore()
  })

  brecha('al confirmar, el correo llega a la dirección registrada del cliente (hoy el sistema solo crea la notificación interna; no envía correo)', async () => {
    mockDb([PERFIL_VET, cita(), UPDATE_OK, [/SELECT[\s\S]*Correo[\s\S]*FROM usuario/, [{ Correo: 'ana@gmail.com', Nombre: 'Ana' }]], TODO_VACIO])
    await confirmar()
    await new Promise(r => setImmediate(r))
    expect(mockEnviarCorreo).toHaveBeenCalledWith(expect.objectContaining({ to: 'ana@gmail.com' }))
  })
})

describe('RF-019 · Veterinario · avisos de las citas asignadas (lo que aún no cumple)', () => {
  brecha('al agendarse una cita para el veterinario, él recibe un aviso (hoy solo se avisa al cliente y cuando se cancela)', async () => {
    mockDb([
      [/FROM mascota m\s+JOIN cliente c/, [{ ID_cliente: 2, ID_usuario: 1 }]],
      [/SELECT ID_cita, Hora FROM cita WHERE ID_veterinario/, []],
      [/INSERT INTO cita/, { insertId: 99 }],
      [/UPDATE cita SET Google_Event_ID/, { affectedRows: 1 }],
      TODO_VACIO
    ])
    await request(app).post('/api/citas').set(auth('cliente', 1)).send({ ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5, Fecha: '2026-12-01', Hora: '09:00' })
    await new Promise(r => setImmediate(r))
    expect(crearNotificacionAutomatica.mock.calls.some(([idUsuario]) => idUsuario === 7)).toBe(true)
  })

  brecha('cada usuario ve solo SUS notificaciones: un veterinario que pide las de otro usuario recibe 403 (hoy no se compara con el id del token)', async () => {
    mockDb([[/FROM notificacion WHERE ID_usuario/, [{ ID_notificacion: 2, ID_usuario: 99 }]]])
    const res = await request(app).get('/api/notificaciones/usuario/99').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
  })
})
