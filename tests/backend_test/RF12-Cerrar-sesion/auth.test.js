// RF-12: Cierre de sesión y seguridad de rutas
// El cierre de sesión borra el token del navegador: sin token (o con uno alterado) las rutas
// protegidas deben rechazar la petición. La base de datos se simula (no hace falta conexión real).
jest.mock('express-rate-limit', () => () => (req, res, next) => next())
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const app = require('../helpers/app')
const { mockDb } = require('../helpers/pruebas')

describe('RF-12: Cierre de Sesión y Seguridad de Rutas (Todos los Roles)', () => {
  it('CP-01: Rol Cliente - Debería denegar el acceso a sus mascotas tras cerrar sesión (401)', async () => {
    const res = await request(app)
      .get('/api/mascotas/cliente/1')
      .set('Authorization', '') // Token vacío (simula logout)

    expect(res.statusCode).toEqual(401)
    expect(res.body.error).toContain('Token no proporcionado')
  })

  it('CP-02: Rol Veterinario - Debería denegar el acceso a la agenda tras cerrar sesión (401)', async () => {
    const res = await request(app)
      .get('/api/citas')
      .set('Authorization', '')

    expect(res.statusCode).toEqual(401)
  })

  it('CP-03: Rol Administrador - Debería denegar el acceso al panel de usuarios tras cerrar sesión (401)', async () => {
    const res = await request(app)
      .get('/api/usuarios')
      .set('Authorization', '')

    expect(res.statusCode).toEqual(401)
  })

  it('CP-04: Debería denegar acceso si se envía un Token alterado (403)', async () => {
    const res = await request(app)
      .get('/api/mascotas')
      .set('Authorization', 'Bearer token_inventado_que_no_existe')

    expect(res.statusCode).toEqual(403)
    expect(res.body.error).toContain('Token invalido o expirado')
  })

  it('CP-05: Debería rechazar un login con contraseña incorrecta (401)', async () => {
    const hash = await bcrypt.hash('la_clave_real', 4)
    mockDb([[/FROM usuario WHERE Correo/, [
      { ID_usuario: 1, Nombre: 'Admin', Correo: 'admin@gmail.com', Telefono: '3001234567', Rol: 'administrador', Contrasena: hash }
    ]]])

    const res = await request(app)
      .post('/api/auth/login')
      .send({ Correo: 'admin@gmail.com', Contrasena: 'clave_incorrecta_123' })

    expect(res.statusCode).toEqual(401)
    expect(res.body.error).toContain('incorrectos')
  })

  it('CP-06: Debería rechazar un login si el correo no existe (401)', async () => {
    mockDb([[/FROM usuario WHERE Correo/, []]])

    const res = await request(app)
      .post('/api/auth/login')
      .send({ Correo: 'noexiste@test.com', Contrasena: '123' })

    expect(res.statusCode).toEqual(401)
  })
})
