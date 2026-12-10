// RF-018 · Gestionar servicios — rol VETERINARIO
// Consulta el catálogo y ve el servicio de sus citas; NO modifica el catálogo (crear, modificar o eliminar → 403).
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const SERVICIO = { Nombre: 'Consulta general', Descripcion: 'Revisión', Categoria: 'Consulta', Precio: 50000 }

describe('RF-018 · Veterinario · consulta', () => {
  test('ve el catálogo de servicios', async () => {
    mockDb([[/FROM servicio/, [{ ID_servicio: 4, Nombre: 'Consulta general', Categoria: 'Consulta', Precio: 50000 }]]])
    const res = await request(app).get('/api/servicios').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ Nombre: 'Consulta general', Precio: 50000 })
  })

  test('cada cita de su agenda trae el nombre del servicio', async () => {
    mockDb([PERFIL_VET, [/FROM cita ci\s+JOIN mascota m/, []]])
    await request(app).get('/api/citas').set(auth('veterinario', 7))
    expect(consultasQue(/FROM cita ci/)[0][0]).toMatch(/s\.Nombre AS Nombre_servicio/)
  })
})

describe('RF-018 · Veterinario · no modifica el catálogo', () => {
  beforeEach(() => mockDb([TODO_VACIO]))

  test.each([
    ['post', '/api/servicios'],
    ['put', '/api/servicios/4'],
    ['delete', '/api/servicios/4']
  ])('%s %s responde 403 y no escribe', async (metodo, ruta) => {
    const res = await request(app)[metodo](ruta).set(auth('veterinario', 7)).send(SERVICIO)
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })
})
