// RF-011 · Gestionar citas — rol VETERINARIO
// Consulta solo las citas asignadas a él, confirma las Pendientes agregando observaciones médicas y marca
// como Completada la que atiende. No elimina citas. Al cancelar, la cita no se borra y el horario se libera.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('@backend/src/services/google-calendar.service', () => ({ crearEventoCalendar: jest.fn() }))
jest.mock('@backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))
const mockSync = { sincronizarCita: jest.fn(), quitar: jest.fn() }
jest.mock('@backend/src/services/notification-sync', () => () => mockSync)

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { crearNotificacionAutomatica } = require('@backend/src/services/notification.service')
const { auth, mockDb, consultasQue, escrituras, huboEscrituras, brecha, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

beforeEach(() => mockSync.sincronizarCita.mockResolvedValue({}))

// Cita 10 del veterinario 5 (el que inicia sesión). La 20 es de otro veterinario (id 9).
const cita = (cambios = {}) => [/FROM cita ci\s+JOIN cliente c ON ci\.ID_cliente = c\.ID_cliente\s+WHERE ci\.ID_cita = \?/, [{
  ID_cita: 10, ID_cliente: 2, ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5,
  Fecha: '2026-12-01', Hora: '09:00:00', Motivo: 'Control', Observaciones: null, Estado: 'Pendiente', ID_usuario_cliente: 1,
  ...cambios
}]]
const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
const base = (c) => [PERFIL_VET, cita(c), UPDATE_OK, TODO_VACIO]
const parchar = (cuerpo, id = 10) => request(app).patch(`/api/citas/${id}`).set(auth('veterinario', 7)).send(cuerpo)
const seActualizo = () => consultasQue(/UPDATE cita SET/).length > 0

describe('RF-011 · Veterinario · consulta solo las citas asignadas a él', () => {
  test('GET /citas filtra por su id de veterinario', async () => {
    mockDb([PERFIL_VET, [/FROM cita ci\s+JOIN mascota m/, [{ ID_cita: 10, Estado: 'Pendiente', Nombre_mascota: 'Firulais', Nombre_servicio: 'Consulta' }]]])
    const res = await request(app).get('/api/citas').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    const [sql, params] = consultasQue(/FROM cita ci/)[0]
    expect(sql).toMatch(/WHERE ci\.ID_veterinario = \?/)
    expect(params).toEqual([5])
  })

  test('cada cita trae fecha, hora, mascota, cliente, servicio, motivo, observaciones y estado', async () => {
    mockDb([PERFIL_VET, [/FROM cita ci\s+JOIN mascota m/, []]])
    await request(app).get('/api/citas').set(auth('veterinario', 7))
    const sql = consultasQue(/FROM cita ci/)[0][0]
    ;['Fecha', 'Hora', 'Motivo', 'Observaciones', 'Estado', 'Nombre_mascota', 'Nombre_cliente', 'Nombre_servicio']
      .forEach(campo => expect(sql).toContain(campo))
  })
})

describe('RF-011 · Veterinario · confirma las citas Pendientes', () => {
  test('confirma agregando observaciones médicas', async () => {
    mockDb(base())
    const res = await parchar({ Estado: 'Confirmada', Observaciones: 'Traer el carnet' })
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)[0][1]).toEqual(['Confirmada', 'Traer el carnet', 10])
  })

  test('al confirmar se genera el aviso al cliente (se sincroniza la notificación de esa cita)', async () => {
    mockDb(base())
    await parchar({ Estado: 'Confirmada' })
    expect(mockSync.sincronizarCita).toHaveBeenCalledWith(10)
  })

  test('acepta el estado en minúscula y lo guarda normalizado', async () => {
    mockDb(base())
    await parchar({ Estado: 'confirmada' })
    expect(consultasQue(/UPDATE cita SET/)[0][1][0]).toBe('Confirmada')
  })

  test('un estado que no existe se rechaza (400)', async () => {
    mockDb(base())
    expect((await parchar({ Estado: 'Aprobada' })).status).toBe(400)
    expect(seActualizo()).toBe(false)
  })

  test('por PATCH solo se pueden cambiar Estado y Observaciones (otro campo → 400)', async () => {
    mockDb(base())
    expect((await parchar({ Estado: 'Confirmada', ID_veterinario: 9 })).status).toBe(400)
    expect(seActualizo()).toBe(false)
  })

  test('solo el veterinario asignado confirma: la cita de otro veterinario responde 403 y no se modifica', async () => {
    mockDb(base({ ID_cita: 20, ID_veterinario: 9 }))
    const res = await parchar({ Estado: 'Confirmada' }, 20)
    expect(res.status).toBe(403)
    expect(seActualizo()).toBe(false)
  })

  brecha('solo se confirman las citas Pendientes: confirmar una Completada responde 409 (hoy la cambia sin revisar el estado actual)', async () => {
    mockDb(base({ Estado: 'Completada' }))
    const res = await parchar({ Estado: 'Confirmada' })
    expect(res.status).toBe(409)
    expect(seActualizo()).toBe(false)
  })
})

describe('RF-011 · Veterinario · atiende y completa la cita', () => {
  test('marca como Completada una cita Confirmada y deja las observaciones (quedan en el historial)', async () => {
    mockDb(base({ Estado: 'Confirmada' }))
    const res = await parchar({ Estado: 'Completada', Observaciones: 'Vacuna aplicada, sin reacciones' })
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)[0][1]).toEqual(['Completada', 'Vacuna aplicada, sin reacciones', 10])
  })

  test('puede dejar solo las observaciones, sin cambiar el estado', async () => {
    mockDb(base({ Estado: 'Confirmada' }))
    const res = await parchar({ Observaciones: 'Control en 15 días' })
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)[0][0]).toBe('UPDATE cita SET Observaciones=? WHERE ID_cita=?')
  })

  brecha('solo se completan citas en estado Confirmada: completar una Pendiente responde 409 (hoy no se revisa)', async () => {
    mockDb(base({ Estado: 'Pendiente' }))
    const res = await parchar({ Estado: 'Completada' })
    expect(res.status).toBe(409)
    expect(seActualizo()).toBe(false)
  })

  test('por PUT no puede reasignar la cita a otro veterinario (se conserva el suyo)', async () => {
    mockDb(base())
    const res = await request(app).put('/api/citas/10').set(auth('veterinario', 7)).send({ ID_veterinario: 9, Observaciones: 'ok' })
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)[0][1][1]).toBe(5)      // ID_veterinario sigue siendo 5
  })

  test('por PUT tampoco puede editar la cita de otro veterinario (403)', async () => {
    mockDb(base({ ID_cita: 20, ID_veterinario: 9 }))
    const res = await request(app).put('/api/citas/20').set(auth('veterinario', 7)).send({ Observaciones: 'x' })
    expect(res.status).toBe(403)
    expect(seActualizo()).toBe(false)
  })
})

describe('RF-011 · Veterinario · cancelar libera el horario y no borra la cita', () => {
  test('cancelar es un cambio de estado (UPDATE), nunca un DELETE', async () => {
    mockDb(base())
    await parchar({ Estado: 'Cancelada' })
    expect(escrituras()).toHaveLength(1)
    expect(escrituras()[0][0]).toMatch(/^UPDATE cita SET Estado/)
    expect(escrituras()[0][1][0]).toBe('Cancelada')
  })

  test('las horas ocupadas no cuentan las citas canceladas (el horario queda libre)', async () => {
    mockDb([[/SELECT Hora FROM cita WHERE ID_veterinario/, []]])
    await request(app).get('/api/citas/horas-ocupadas?ID_veterinario=5&Fecha=2026-12-01').set(auth('veterinario', 7))
    expect(consultasQue(/SELECT Hora FROM cita/)[0][0]).toMatch(/<>\s*'Cancelada'/)
  })

  test('cuando cancela el propio veterinario no se le notifica a sí mismo', async () => {
    mockDb(base())
    await parchar({ Estado: 'Cancelada' })
    await new Promise(r => setImmediate(r))
    expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
  })
})

describe('RF-011 · Veterinario · no elimina citas', () => {
  test('DELETE /citas/:id es solo del administrador: 403 y no escribe', async () => {
    mockDb(base())
    const res = await request(app).delete('/api/citas/10').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
    expect(mockSync.quitar).not.toHaveBeenCalled()
  })
})
