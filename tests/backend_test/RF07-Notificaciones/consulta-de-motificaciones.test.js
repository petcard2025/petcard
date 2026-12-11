// Pruebas del Sistema de Notificaciones · Consulta
// Listado general, por usuario, no leídas y por id.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/src/services/sms.service', () => ({ enviarSMS: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const NOTIF = { ID_notificacion: 3, ID_usuario: 5, Mensaje: 'Tu cita es mañana', Leida: 0 }
const admin = () => auth('administrador')

describe('Notificaciones · Consulta', () => {
  test.each([
    '/api/notificaciones',
    '/api/notificaciones/3',
    '/api/notificaciones/usuario/5',
    '/api/notificaciones/usuario/5/no-leidas'
  ])('401 sin token en GET %s', async (ruta) => {
    mockDb([[/notificacion/, [NOTIF]]])
    expect((await request(app).get(ruta)).status).toBe(401)
    expect(consultasQue(/notificacion/)).toHaveLength(0)
  })

  test('lista todas las notificaciones', async () => {
    mockDb([[/FROM notificacion n/, [NOTIF]]])
    const res = await request(app).get('/api/notificaciones').set(admin())
    expect(res.status).toBe(200)
    expect(res.body).toEqual([NOTIF])
  })

  test('lista las notificaciones de un usuario, filtrando por su id', async () => {
    mockDb([[/FROM notificacion WHERE ID_usuario/, [NOTIF]]])
    const res = await request(app).get('/api/notificaciones/usuario/5').set(admin())
    expect(res.status).toBe(200)
    expect(consultasQue(/WHERE ID_usuario/)[0][1]).toEqual(['5'])
  })

  test('lista solo las no leídas de un usuario', async () => {
    mockDb([[/Leida = 0/, [NOTIF]]])
    const res = await request(app).get('/api/notificaciones/usuario/5/no-leidas').set(admin())
    expect(res.status).toBe(200)
    expect(res.body).toEqual([NOTIF])
  })

  test('devuelve una notificación por id', async () => {
    mockDb([[/WHERE ID_notificacion/, [NOTIF]]])
    const res = await request(app).get('/api/notificaciones/3').set(admin())
    expect(res.status).toBe(200)
    expect(res.body).toEqual(NOTIF)
  })

  test('404 si la notificación no existe', async () => {
    mockDb([[/WHERE ID_notificacion/, []]])
    const res = await request(app).get('/api/notificaciones/999').set(admin())
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Notificacion no encontrada')
  })

  test.each([
    '/api/notificaciones',
    '/api/notificaciones/3',
    '/api/notificaciones/usuario/5',
    '/api/notificaciones/usuario/5/no-leidas'
  ])('500 si falla la base de datos en GET %s', async (ruta) => {
    mockDb([[/notificacion/, falla('sin conexión')]])
    const res = await request(app).get(ruta).set(admin())
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('sin conexión')
  })
})
