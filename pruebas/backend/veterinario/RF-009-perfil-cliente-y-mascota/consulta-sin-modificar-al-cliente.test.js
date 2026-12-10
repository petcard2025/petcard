// RF-009 · Perfil digital del cliente y de la mascota — rol VETERINARIO
// Consulta el perfil de la mascota que atiende y los datos de contacto de su dueño;
// NO modifica los datos personales del cliente.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, brecha, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const CATALOGO = [/FROM mascota m\s+LEFT JOIN cliente c/, [
  { ID_mascota: 3, Nombre: 'Firulais', Especie: 'Perro', Raza: 'Criollo', Peso: 12, Fecha_nacimiento: '2022-05-10', Nombre_dueno: 'Ana López' }
]]

describe('RF-009 · Veterinario · consulta el perfil de la mascota', () => {
  test('ve el perfil de la mascota (nombre, especie, raza, peso, nacimiento) y el nombre del dueño', async () => {
    mockDb([CATALOGO])
    const res = await request(app).get('/api/mascotas/catalogo').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ Nombre: 'Firulais', Especie: 'Perro', Raza: 'Criollo', Peso: 12, Nombre_dueno: 'Ana López' })
    expect(res.body[0].Fecha_nacimiento).toBe('2022-05-10')   // la edad se calcula a partir de esta fecha
  })

  brecha('la consulta de la ficha incluye los datos de contacto del dueño: teléfono y correo (hoy solo trae el nombre)', async () => {
    mockDb([CATALOGO])
    await request(app).get('/api/mascotas/catalogo').set(auth('veterinario', 7))
    const sql = consultasQue(/FROM mascota m/)[0][0]
    expect(sql).toMatch(/u\.Telefono/)
    expect(sql).toMatch(/u\.Correo/)
  })
})

describe('RF-009 · Veterinario · no modifica los datos personales del cliente', () => {
  beforeEach(() => mockDb([TODO_VACIO]))

  test('editar un usuario/cliente (PUT /usuarios/:id) responde 403 y no escribe', async () => {
    const res = await request(app).put('/api/usuarios/12').set(auth('veterinario', 7)).send({ Nombre: 'Otro', Rol: 'cliente', Telefono: '3000000000' })
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  test('la lista de clientes con sus datos personales (GET /clientes) es del administrador: 403', async () => {
    const res = await request(app).get('/api/clientes').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
  })
})
