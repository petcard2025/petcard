// RF-007 · Registrar mascota — rol VETERINARIO
// El veterinario NO registra mascotas: consulta la ficha de las que atiende (RF-008).
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, huboEscrituras, brecha, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const MASCOTA = { ID_cliente: 2, Nombre: 'Firulais', Especie: 'Perro', Sexo: 'Macho', Raza: 'Criollo', Peso: 12, Fecha_nacimiento: '2022-05-10' }

describe('RF-007 · Veterinario · no registra mascotas', () => {
  beforeEach(() => mockDb([[/INSERT INTO mascota/, { insertId: 50 }], TODO_VACIO]))

  brecha('POST /mascotas responde 403 para el veterinario y no inserta (hoy cualquier usuario con sesión puede registrar)', async () => {
    const res = await request(app).post('/api/mascotas').set(auth('veterinario', 7)).send(MASCOTA)
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  test('sin sesión no se puede registrar ninguna mascota (401)', async () => {
    const res = await request(app).post('/api/mascotas').send(MASCOTA)
    expect(res.status).toBe(401)
    expect(huboEscrituras()).toBe(false)
  })

  test('lo que sí hace: consulta la ficha de las mascotas (catálogo de veterinarios y administradores)', async () => {
    mockDb([[/FROM mascota m\s+LEFT JOIN cliente c/, [{ ID_mascota: 3, Nombre: 'Firulais', Especie: 'perro', Nombre_dueno: 'Ana López' }]]])
    const res = await request(app).get('/api/mascotas/catalogo').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ Nombre: 'Firulais', Especie: 'Perro', Nombre_dueno: 'Ana López' })
  })
})
