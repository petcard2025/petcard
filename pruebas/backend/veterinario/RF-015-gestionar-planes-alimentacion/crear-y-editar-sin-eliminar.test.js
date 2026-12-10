// RF-015 · Gestionar planes de alimentación — rol VETERINARIO
// Crea y edita los planes de las mascotas que atendió; NO elimina planes.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const ATENDIO = [/SELECT 1 FROM cita WHERE/, [{ x: 1 }]]
const PLAN_DE_MASCOTA_3 = [/SELECT ID_mascota, ID_servicio FROM planalimentacion/, [{ ID_mascota: 3, ID_servicio: 4 }]]
const PLAN = { ID_mascota: 3, ID_servicio: 4, Tipo_dieta: 'BARF', Frecuencia: '2 veces al día', Calorias: 800 }

describe('RF-015 · Veterinario · crea y edita, no elimina', () => {
  test('eliminar un plan es solo del administrador: 403 y no se borra nada', async () => {
    mockDb([PERFIL_VET, [/DELETE FROM planalimentacion/, { affectedRows: 1 }], TODO_VACIO])
    const res = await request(app).delete('/api/alimentacion/50').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  test('al crear o editar aplica las validaciones (calorías fuera de rango → 400, sin escribir)', async () => {
    mockDb([PERFIL_VET, PLAN_DE_MASCOTA_3, ATENDIO, [/INSERT|UPDATE/, { insertId: 1 }]])
    const crear = await request(app).post('/api/alimentacion').set(auth('veterinario', 7)).send({ ...PLAN, Calorias: 0 })
    const editar = await request(app).put('/api/alimentacion/50').set(auth('veterinario', 7)).send({ ...PLAN, Calorias: 99999 })
    expect(crear.status).toBe(400)
    expect(editar.status).toBe(400)
    expect(huboEscrituras()).toBe(false)
  })

  test('edita correctamente un plan de una mascota que atendió', async () => {
    mockDb([PERFIL_VET, PLAN_DE_MASCOTA_3, ATENDIO, [/UPDATE planalimentacion SET/, { affectedRows: 1 }]])
    const res = await request(app).put('/api/alimentacion/50').set(auth('veterinario', 7)).send(PLAN)
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE planalimentacion SET/)).toHaveLength(1)
  })
})
