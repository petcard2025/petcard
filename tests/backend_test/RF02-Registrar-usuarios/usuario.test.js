// RF-02: Módulo de Registro de Usuarios (POST /api/usuarios)
// La base de datos se simula: estas pruebas no necesitan conexión a PostgreSQL/Supabase.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { mockDb, consultasQue } = require('../helpers/pruebas')

describe('RF-02: Módulo de Registro de Usuarios', () => {
  const nuevoUsuario = {
    Nombre: 'Laura',
    Apellido: 'Tester',
    Correo: `laura_${Date.now()}@petcard.com`,
    Telefono: '3001234567',
    Contrasena: 'Password123!',
    Direccion: 'Calle 10 # 5-20',
    Rol: 'cliente'
  }

  const INSERTAR_OK = [/INSERT INTO usuario/, { insertId: 10 }]

  it('CP-01: Debería registrar un usuario válido y retornar 200', async () => {
    mockDb([INSERTAR_OK])
    const res = await request(app).post('/api/usuarios').send(nuevoUsuario)

    expect(res.statusCode).toEqual(200)
    expect(res.body).toHaveProperty('ID_usuario')
    expect(res.body.Nombre).toBe('Laura Tester')
    expect(res.body.Correo).toBe(nuevoUsuario.Correo)
  })

  it('CP-02: Debería fallar (400) si falta el campo correo', async () => {
    mockDb([INSERTAR_OK])
    const res = await request(app).post('/api/usuarios').send({ ...nuevoUsuario, Correo: '' })

    expect(res.statusCode).toEqual(400)
    expect(res.body.error).toContain('Faltan campos obligatorios')
    expect(consultasQue(/INSERT INTO usuario/)).toHaveLength(0)
  })

  it('CP-03: Debería fallar (400) si falta la contraseña', async () => {
    mockDb([INSERTAR_OK])
    const res = await request(app)
      .post('/api/usuarios')
      .send({ Nombre: 'Sin Pass', Correo: 'test@test.com', Rol: 'cliente' })

    expect(res.statusCode).toEqual(400)
    expect(consultasQue(/INSERT INTO usuario/)).toHaveLength(0)
  })

  it('CP-04: No debería permitir registrar dos usuarios con el mismo correo', async () => {
    // La primera inserción funciona; la segunda la rechaza la restricción UNIQUE del correo.
    let inserciones = 0
    mockDb([[/INSERT INTO usuario/, (params, cb) => {
      inserciones++
      if (inserciones === 1) return cb(null, { insertId: 10 })
      cb(new Error('duplicate key value violates unique constraint "usuario_correo_key"'))
    }]])

    const primero = await request(app).post('/api/usuarios').send(nuevoUsuario)
    const repetido = await request(app).post('/api/usuarios').send(nuevoUsuario) // mismo correo del CP-01

    expect(primero.statusCode).toEqual(200)
    expect(repetido.statusCode).not.toEqual(200)
    expect(repetido.body).toHaveProperty('error')
  })

  it('CP-05: Por seguridad, la API nunca debe devolver la contraseña', async () => {
    mockDb([INSERTAR_OK])
    const res = await request(app)
      .post('/api/usuarios')
      .send({ ...nuevoUsuario, Correo: `seguro_${Date.now()}@test.com` })

    expect(res.statusCode).toEqual(200)
    expect(res.body.Contrasena).toBeUndefined()
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$|Password123!/)
  })
})
