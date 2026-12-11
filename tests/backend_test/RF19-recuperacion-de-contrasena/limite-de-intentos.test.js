// RF19 - Límite de intentos (aquí SÍ se usa el limitador real)
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn((sql, params, cb) => cb(null, [])) }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')

describe('RF19 · Límite de intentos', () => {
  test('CP-12: la cuarta solicitud de token en una hora responde 429', async () => {
    const estados = []
    for (let i = 0; i < 4; i++) {
      estados.push((await request(app).post('/api/auth/forgot-password').send({ Correo: 'ana@gmail.com' })).status)
    }
    expect(estados).toEqual([200, 200, 200, 429])
  })

  test.failing('DEF-06: probar muchos tokens seguidos debe bloquearse (fuerza bruta)', async () => {
    let ultimo
    for (let i = 0; i < 30; i++) {
      ultimo = await request(app).post('/api/auth/reset-password')
        .send({ codigo: String(100000 + i), nuevaContrasena: 'ClaveNueva2!' })
    }
    expect(ultimo.status).toBe(429)
  })
})
