// RF-014 · Módulo de alimentación — rol VETERINARIO
// Crea y edita el plan de las mascotas que haya atendido y deja visibles las alergias.
// (El resto de casos del módulo está en nutrition.test.js, de esta misma carpeta.)
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const ATENDIO = [/SELECT 1 FROM cita WHERE/, [{ x: 1 }]]
const NO_ATENDIO = [/SELECT 1 FROM cita WHERE/, []]
const PLAN_DE_MASCOTA_3 = [/SELECT ID_mascota, ID_servicio FROM planalimentacion/, [{ ID_mascota: 3, ID_servicio: 4 }]]
const INSERT_OK = [/INSERT INTO planalimentacion/, { insertId: 50 }]
const UPDATE_OK = [/UPDATE planalimentacion SET/, { affectedRows: 1 }]
const PLAN = { ID_mascota: 3, ID_servicio: 4, Tipo_dieta: 'Hipoalergénica', Frecuencia: '2 veces al día', Alergias: 'Pollo y lácteos', Calorias: 800 }
const comoVet = (metodo, ruta) => request(app)[metodo](ruta).set(auth('veterinario', 7))

describe('RF-014 · Veterinario · solo crea o edita planes de mascotas que atendió', () => {
  test('crea el plan de una mascota que atendió', async () => {
    mockDb([PERFIL_VET, ATENDIO, INSERT_OK])
    const res = await comoVet('post', '/api/alimentacion').send(PLAN)
    expect(res.status).toBe(200)
    expect(res.body.ID_planAlimentacion).toBe(50)
  })

  test('si no la atendió: 403 y no inserta', async () => {
    mockDb([PERFIL_VET, NO_ATENDIO, INSERT_OK])
    const res = await comoVet('post', '/api/alimentacion').send(PLAN)
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  test('edita el plan de una mascota que atendió', async () => {
    mockDb([PERFIL_VET, PLAN_DE_MASCOTA_3, ATENDIO, UPDATE_OK])
    expect((await comoVet('put', '/api/alimentacion/50').send(PLAN)).status).toBe(200)
  })

  test('si no la atendió, no puede editar el plan (403 y sin escribir)', async () => {
    mockDb([PERFIL_VET, PLAN_DE_MASCOTA_3, NO_ATENDIO, UPDATE_OK])
    const res = await comoVet('put', '/api/alimentacion/50').send(PLAN)
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  test('GET /alimentacion le muestra solo los planes de las mascotas que atendió', async () => {
    mockDb([PERFIL_VET, [/FROM planalimentacion pa/, [{ ID_planAlimentacion: 50 }]]])
    await comoVet('get', '/api/alimentacion')
    const [sql, params] = consultasQue(/FROM planalimentacion pa/)[0]
    expect(sql).toMatch(/ci\.ID_veterinario = \?/)
    expect(params).toEqual([5])
  })
})

describe('RF-014 · Veterinario · alergias y cambios de dieta', () => {
  test('las alergias se guardan con el plan', async () => {
    mockDb([PERFIL_VET, ATENDIO, INSERT_OK])
    await comoVet('post', '/api/alimentacion').send(PLAN)
    expect(consultasQue(/INSERT INTO planalimentacion/)[0][1]).toContain('Pollo y lácteos')
  })

  test('un cambio de dieta o de alergias actualiza el plan vigente (UPDATE del mismo plan)', async () => {
    mockDb([PERFIL_VET, PLAN_DE_MASCOTA_3, ATENDIO, UPDATE_OK])
    await comoVet('put', '/api/alimentacion/50').send({ ...PLAN, Tipo_dieta: 'BARF', Alergias: 'Pollo, lácteos y trigo' })
    const params = consultasQue(/UPDATE planalimentacion SET/)[0][1]
    expect(params).toContain('BARF')
    expect(params).toContain('Pollo, lácteos y trigo')
    expect(params.at(-1)).toBe('50')
  })

  test('el historial de la mascota trae las alergias y pone primero el plan vigente (Activo)', async () => {
    mockDb([[/FROM planalimentacion WHERE ID_mascota/, [{ ID_planAlimentacion: 50, Alergias: 'Pollo y lácteos', Revision_nutricional: 'Activo' }]]])
    const res = await comoVet('get', '/api/alimentacion/mascota/3')
    expect(res.status).toBe(200)
    expect(res.body[0].Alergias).toBe('Pollo y lácteos')
    expect(consultasQue(/FROM planalimentacion WHERE ID_mascota/)[0][0]).toMatch(/Revision_nutricional = 'Activo' THEN 0/)
  })
})
