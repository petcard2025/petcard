// RF-006 · Registrar administradores — rol VETERINARIO
// El veterinario no tiene acceso al formulario ni a la lista de administradores, y una petición suya
// para crear un administrador se rechaza con 403.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, brecha, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const NUEVO_ADMIN = {
  Nombre: 'Nuevo', Apellido: 'Admin', Correo: 'nuevo.admin@petcard.com',
  Telefono: '3001234567', Contrasena: 'Clave1234', Rol: 'administrador'
}

describe('RF-006 · Veterinario · sin acceso a administradores', () => {
  beforeEach(() => mockDb([[/INSERT INTO usuario/, { insertId: 40 }], TODO_VACIO]))

  test('GET /administradores responde 403', async () => {
    const res = await request(app).get('/api/administradores').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
  })

  test('sin token no se puede ni consultar la lista (401)', async () => {
    const res = await request(app).get('/api/administradores')
    expect(res.status).toBe(401)
  })

  brecha('la petición de un veterinario para crear un administrador responde 403 y no inserta (hoy POST /usuarios lo permite)', async () => {
    const res = await request(app).post('/api/usuarios').set(auth('veterinario', 7)).send(NUEVO_ADMIN)
    expect(res.status).toBe(403)
    expect(consultasQue(/INSERT INTO usuario/)).toHaveLength(0)
  })

  test('el veterinario tampoco puede convertir su propia cuenta en administrador (PUT /usuarios es del administrador)', async () => {
    const res = await request(app).put('/api/usuarios/7').set(auth('veterinario', 7)).send({ Nombre: 'Yo', Rol: 'administrador' })
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })
})
