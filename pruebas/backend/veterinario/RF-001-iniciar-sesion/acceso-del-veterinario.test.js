// RF-001 · Iniciar sesión — rol VETERINARIO
// El veterinario entra con correo y contraseña, recibe un token JWT de 8 horas y solo abre su panel
// (citas asignadas y módulos clínicos). Lo que es del administrador responde 403 y no modifica datos.
jest.mock('express-rate-limit', () => () => (req, res, next) => next())
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, huboEscrituras, brecha, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const CLAVE = 'Clave1234'
const CORREO = 'vet@petcard.com'
let hash
beforeAll(async () => { hash = await bcrypt.hash(CLAVE, 4) })

const usuarioVet = () => [/FROM usuario WHERE Correo=\?/, [
  { ID_usuario: 7, Nombre: 'Dr. Pérez', Correo: CORREO, Telefono: '3001234567', Rol: 'veterinario', Contrasena: hash }
]]
const iniciarSesion = (ruta = '/api/auth/login-admin', cuerpo = { Correo: CORREO, Contrasena: CLAVE }) =>
  request(app).post(ruta).send(cuerpo)

describe('RF-001 · Veterinario · inicio de sesión', () => {
  test('con credenciales válidas entra y recibe un token con su rol', async () => {
    mockDb([usuarioVet()])
    const res = await iniciarSesion()
    expect(res.status).toBe(200)
    expect(res.body.usuario).toMatchObject({ ID_usuario: 7, Rol: 'veterinario', Correo: CORREO })
    expect(jwt.verify(res.body.token, process.env.JWT_SECRET)).toMatchObject({ ID_usuario: 7, Rol: 'veterinario' })
  })

  test('el token vence a las 8 horas', async () => {
    mockDb([usuarioVet()])
    const { token } = (await iniciarSesion()).body
    const { iat, exp } = jwt.decode(token)
    expect(exp - iat).toBe(8 * 60 * 60)
  })

  test('la respuesta nunca incluye la contraseña ni su hash', async () => {
    mockDb([usuarioVet()])
    const res = await iniciarSesion()
    expect(JSON.stringify(res.body)).not.toMatch(/Contrasena|\$2[aby]\$/)
  })

  test('contraseña incorrecta y correo inexistente dan el mismo mensaje genérico', async () => {
    mockDb([usuarioVet()])
    const claveMala = await iniciarSesion(undefined, { Correo: CORREO, Contrasena: 'otra-clave' })
    mockDb([[/FROM usuario WHERE Correo=\?/, []]])
    const correoMalo = await iniciarSesion(undefined, { Correo: 'nadie@petcard.com', Contrasena: CLAVE })
    expect(claveMala.status).toBe(401)
    expect(correoMalo.status).toBe(401)
    expect(correoMalo.body).toEqual(claveMala.body)
    expect(claveMala.body.error).toBe('Correo o contrasena incorrectos')
  })

  brecha('el token que entrega el login general (/auth/login) también vence a las 8 horas (hoy: 24 h por defecto)', async () => {
    mockDb([usuarioVet()])
    const { token } = (await iniciarSesion('/api/auth/login')).body
    const { iat, exp } = jwt.decode(token)
    expect(exp - iat).toBe(8 * 60 * 60)
  })
})

describe('RF-001 · Veterinario · solo ve los módulos de su perfil', () => {
  beforeEach(() => mockDb([PERFIL_VET, TODO_VACIO]))

  test.each([
    ['GET', '/api/citas'],
    ['GET', '/api/alimentacion'],
    ['GET', '/api/vacunas'],
    ['GET', '/api/mascotas/catalogo'],
    ['GET', '/api/veterinarios'],
    ['GET', '/api/servicios']
  ])('puede abrir %s %s', async (metodo, ruta) => {
    const res = await request(app)[metodo.toLowerCase()](ruta).set(auth('veterinario', 7))
    expect(res.status).toBe(200)
  })

  test.each([
    ['get', '/api/usuarios'],
    ['get', '/api/clientes'],
    ['get', '/api/mascotas'],
    ['get', '/api/administradores'],
    ['post', '/api/servicios'],
    ['put', '/api/servicios/1'],
    ['delete', '/api/servicios/1'],
    ['put', '/api/usuarios/2'],
    ['delete', '/api/usuarios/2'],
    ['delete', '/api/citas/1'],
    ['delete', '/api/alimentacion/1'],
    ['post', '/api/sms/enviar']
  ])('%s %s es del administrador: responde 403 y no modifica datos', async (metodo, ruta) => {
    const res = await request(app)[metodo](ruta).set(auth('veterinario', 7)).send({ Nombre: 'X', Precio: 1 })
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })
})

describe('RF-001 · Veterinario · sesiones no válidas', () => {
  test('401 si la petición no trae token', async () => {
    const res = await request(app).get('/api/citas')
    expect(res.status).toBe(401)
  })

  test('un token falso o manipulado se rechaza', async () => {
    const res = await request(app).get('/api/citas').set('Authorization', 'Bearer esto.no.sirve')
    expect([401, 403]).toContain(res.status)
  })

  brecha('un token vencido responde 401 (hoy responde 403)', async () => {
    const vencido = jwt.sign({ ID_usuario: 7, Rol: 'veterinario' }, process.env.JWT_SECRET, { expiresIn: -10 })
    const res = await request(app).get('/api/citas').set('Authorization', `Bearer ${vencido}`)
    expect(res.status).toBe(401)
  })

  test('un veterinario sin perfil profesional registrado no entra a sus citas (403)', async () => {
    mockDb([[/FROM veterinario WHERE ID_usuario/, []], TODO_VACIO])
    const res = await request(app).get('/api/citas').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
  })
})
