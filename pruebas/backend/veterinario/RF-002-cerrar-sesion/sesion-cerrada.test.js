// RF-002 · Cerrar sesión — rol VETERINARIO
// El cierre de sesión se hace en el dispositivo: se borra el token (la API no guarda sesiones).
// Desde el backend se comprueba lo que de verdad importa: sin token, las pantallas protegidas del veterinario dejan de abrirse.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const db = require('@backend/src/config/database')
const { auth, mockDb, PERFIL_VET, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const RUTAS_DEL_PANEL_VET = [
  ['get', '/api/citas'],
  ['patch', '/api/citas/1'],
  ['put', '/api/citas/1'],
  ['get', '/api/alimentacion'],
  ['post', '/api/alimentacion'],
  ['put', '/api/alimentacion/1'],
  ['get', '/api/vacunas'],
  ['post', '/api/vacunas'],
  ['get', '/api/mascotas/catalogo'],
  ['get', '/api/veterinarios'],
  ['get', '/api/notificaciones/usuario/7']
]

describe('RF-002 · Veterinario · después de cerrar sesión (sin token)', () => {
  beforeEach(() => mockDb([PERFIL_VET, TODO_VACIO]))

  test.each(RUTAS_DEL_PANEL_VET)('%s %s deja de abrirse: 401 y sin tocar la base', async (metodo, ruta) => {
    const res = await request(app)[metodo](ruta).send({})
    expect(res.status).toBe(401)
    expect(db.query).not.toHaveBeenCalled()
  })

  test('mientras el token exista, las mismas pantallas sí abren (contraste)', async () => {
    const res = await request(app).get('/api/citas').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
  })

  test('la sesión no vive en el servidor: no existe un endpoint de cierre de sesión', async () => {
    const res = await request(app).post('/api/auth/logout').set(auth('veterinario', 7))
    expect(res.status).toBe(404)
  })
})
