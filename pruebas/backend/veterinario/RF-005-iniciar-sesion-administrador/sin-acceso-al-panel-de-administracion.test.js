// RF-005 · Iniciar sesión como administrador — rol VETERINARIO
// El veterinario usa su propio panel: aunque sus credenciales sean válidas, no entra al panel de
// administración (su token no abre ninguna ruta del administrador).
jest.mock('express-rate-limit', () => () => (req, res, next) => next())
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const app = require('@pruebas/helpers/app')
const { mockDb, huboEscrituras, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const CLAVE = 'Clave1234'
let hash
beforeAll(async () => { hash = await bcrypt.hash(CLAVE, 4) })

const cuenta = (Rol) => [/FROM usuario WHERE Correo=\?/, [
  { ID_usuario: 7, Nombre: 'Persona Prueba', Correo: 'p@petcard.com', Telefono: '3001234567', Rol, Contrasena: hash }
]]
const loginAdmin = (cuerpo = { Correo: 'p@petcard.com', Contrasena: CLAVE }) =>
  request(app).post('/api/auth/login-admin').send(cuerpo)

describe('RF-005 · Veterinario · el token que recibe no abre el panel de administración', () => {
  const RUTAS_DE_ADMINISTRACION = [
    '/api/usuarios', '/api/clientes', '/api/mascotas', '/api/administradores'
  ]

  test.each(RUTAS_DE_ADMINISTRACION)('con su token, GET %s responde 403', async (ruta) => {
    mockDb([cuenta('veterinario'), TODO_VACIO])
    const { token, usuario } = (await loginAdmin()).body
    expect(usuario.Rol).toBe('veterinario')           // el token NO lleva rol de administrador
    const res = await request(app).get(ruta).set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
  })

  test('con su token no puede crear, editar ni borrar nada del panel de administración', async () => {
    mockDb([cuenta('veterinario'), TODO_VACIO])
    const { token } = (await loginAdmin()).body
    const h = { Authorization: `Bearer ${token}` }
    const respuestas = await Promise.all([
      request(app).put('/api/usuarios/2').set(h).send({ Nombre: 'X', Rol: 'administrador' }),
      request(app).delete('/api/usuarios/2').set(h),
      request(app).post('/api/servicios').set(h).send({ Nombre: 'Servicio nuevo', Precio: 1 }),
      request(app).delete('/api/citas/1').set(h)
    ])
    respuestas.forEach(r => expect(r.status).toBe(403))
    expect(huboEscrituras()).toBe(false)
  })
})

describe('RF-005 · Veterinario · otras cuentas y credenciales incorrectas', () => {
  test('una cuenta de cliente con credenciales válidas no pasa por esta pantalla (403)', async () => {
    mockDb([cuenta('cliente')])
    const res = await loginAdmin()
    expect(res.status).toBe(403)
    expect(res.body.token).toBeUndefined()
  })

  test('credenciales incorrectas: mensaje genérico', async () => {
    mockDb([cuenta('veterinario')])
    const res = await loginAdmin({ Correo: 'p@petcard.com', Contrasena: 'mala' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Correo o contrasena incorrectos')
  })
})
