// RF-016 · Historial de servicios — rol VETERINARIO
// Al atender la cita deja sus observaciones médicas y la marca como Completada (con eso la atención entra al historial);
// consulta el historial de cualquier mascota. Solo el veterinario asignado registra la atención de SU cita.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, brecha, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const cita = (cambios = {}) => [/FROM cita ci\s+JOIN cliente c ON ci\.ID_cliente = c\.ID_cliente\s+WHERE ci\.ID_cita = \?/, [{
  ID_cita: 10, ID_cliente: 2, ID_mascota: 3, ID_servicio: 4, ID_veterinario: 5,
  Fecha: '2026-12-01', Hora: '09:00:00', Motivo: 'Control', Observaciones: null, Estado: 'Confirmada', ID_usuario_cliente: 1, ...cambios
}]]
const UPDATE_OK = [/UPDATE cita SET/, { affectedRows: 1 }]
const atender = (cuerpo, id = 10) => request(app).patch(`/api/citas/${id}`).set(auth('veterinario', 7)).send(cuerpo)

describe('RF-016 · Veterinario · registra la atención', () => {
  test('deja las observaciones médicas y marca la cita como Completada', async () => {
    mockDb([PERFIL_VET, cita(), UPDATE_OK, TODO_VACIO])
    const res = await atender({ Estado: 'Completada', Observaciones: 'Desparasitación aplicada. Control en 3 meses.' })
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE cita SET/)[0][1]).toEqual(['Completada', 'Desparasitación aplicada. Control en 3 meses.', 10])
  })

  test('solo el veterinario asignado registra la atención de su cita (la de otro: 403, sin escribir)', async () => {
    mockDb([PERFIL_VET, cita({ ID_veterinario: 9 }), UPDATE_OK, TODO_VACIO])
    const res = await atender({ Estado: 'Completada', Observaciones: 'x' })
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  brecha('solo se registra la atención si la cita está Confirmada: una cita Pendiente o Cancelada responde 409 (hoy no se revisa)', async () => {
    mockDb([PERFIL_VET, cita({ Estado: 'Cancelada' }), UPDATE_OK, TODO_VACIO])
    const res = await atender({ Estado: 'Completada', Observaciones: 'x' })
    expect(res.status).toBe(409)
    expect(huboEscrituras()).toBe(false)
  })
})

describe('RF-016 · Veterinario · consulta el historial de cualquier mascota', () => {
  test('vacunas y plan de alimentación de la mascota elegida (por su id, sin mezclar mascotas)', async () => {
    mockDb([
      [/FROM carnetvacunas WHERE ID_mascota/, [{ ID_carnetVacunas: 60 }]],
      [/FROM planalimentacion WHERE ID_mascota/, [{ ID_planAlimentacion: 50 }]]
    ])
    const vac = await request(app).get('/api/vacunas/mascota/3').set(auth('veterinario', 7))
    const ali = await request(app).get('/api/alimentacion/mascota/3').set(auth('veterinario', 7))
    expect(vac.status).toBe(200)
    expect(ali.status).toBe(200)
    expect(consultasQue(/FROM carnetvacunas WHERE ID_mascota/)[0][1]).toEqual(['3'])
    expect(consultasQue(/FROM planalimentacion WHERE ID_mascota/)[0][1]).toEqual(['3'])
  })

  test('cada atención muestra fecha, servicio, veterinario y observaciones médicas', async () => {
    mockDb([PERFIL_VET, [/FROM cita ci\s+JOIN mascota m/, []]])
    await request(app).get('/api/citas').set(auth('veterinario', 7))
    const sql = consultasQue(/FROM cita ci/)[0][0]
    ;['Fecha', 'Nombre_servicio', 'Nombre_veterinario', 'Observaciones'].forEach(c => expect(sql).toContain(c))
  })

  test('el historial exige sesión (401 sin token)', async () => {
    expect((await request(app).get('/api/vacunas/mascota/3')).status).toBe(401)
    expect((await request(app).get('/api/alimentacion/mascota/3')).status).toBe(401)
  })
})
