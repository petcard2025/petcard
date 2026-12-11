// RF10 - Registro de administrador (pruebas de Diego)
// Solo un administrador existente puede crear cuentas con privilegios elevados:
// la ruta POST /api/administradores exige token y rol administrador, y el registro público
// (POST /api/usuarios) solo permite crear clientes.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue } = require('../helpers/pruebas')

const NUEVO = { Nombre: 'Admin de Prueba', Correo: 'admin@petcard.co', Usuario: 'admin.prueba', Contrasena: 'secreto-123' }
const ESCRITURAS = [[/INSERT INTO usuario/, { insertId: 70 }], [/INSERT INTO administrador/, { insertId: 12 }]]

describe('RF10 · Quién puede registrar administradores', () => {
  test('401 sin token (la ruta POST requiere iniciar sesión)', async () => {
    mockDb(ESCRITURAS)
    const res = await request(app).post('/api/administradores').send(NUEVO)
    expect(res.status).toBe(401)
    expect(consultasQue(/INSERT INTO/)).toHaveLength(0)
  })

  test('403 con un token inválido', async () => {
    const res = await request(app).post('/api/administradores').set('Authorization', 'Bearer falso').send(NUEVO)
    expect(res.status).toBe(403)
  })

  test.each(['cliente', 'veterinario'])('bloquea a "%s" en la ruta de creación (403, sin escribir)', async (Rol) => {
    mockDb(ESCRITURAS)
    const res = await request(app).post('/api/administradores').set(auth(Rol)).send(NUEVO)
    expect(res.status).toBe(403)
    expect(consultasQue(/INSERT INTO/)).toHaveLength(0)
  })

  test('un administrador sí puede crear la cuenta', async () => {
    mockDb(ESCRITURAS)
    expect((await request(app).post('/api/administradores').set(auth('administrador')).send(NUEVO)).status).toBe(201)
  })
})

describe('RF10 · El registro público no crea roles elevados (POST /api/usuarios)', () => {
  test.each(['administrador', 'veterinario'])('rechaza crear una cuenta "%s" desde el registro público (403)', async (Rol) => {
    mockDb(ESCRITURAS)
    const res = await request(app).post('/api/usuarios')
      .send({ Nombre: 'Intruso', Correo: 'x@petcard.co', Contrasena: 'secreto-123', Rol })
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/solo permite crear cuentas de cliente/)
    expect(consultasQue(/INSERT INTO/)).toHaveLength(0)
  })
})
