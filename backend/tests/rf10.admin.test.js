jest.mock('../src/config/database', () => ({ query: jest.fn() }))
jest.mock('jsonwebtoken', () => ({ verify: jest.fn(), sign: jest.fn() }), { virtual: true })
jest.mock('express', () => ({ Router: () => {
  const router = { stack: [] }
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    router[method] = (path, ...handlers) => router.stack.push({ route: { path, methods: { [method]: true }, stack: handlers.map(handle => ({ name: handle.name })) } })
  }
  return router
} }), { virtual: true })
jest.mock('bcrypt', () => ({ hash: jest.fn().mockResolvedValue('hashed-secret') }), { virtual: true })

const db = require('../src/config/database')
const bcrypt = require('bcrypt')
const controller = require('../src/controllers/admin.controller')
const userController = require('../src/controllers/user.controller')
const { verifyAdmin } = require('../src/middlewares/auth')
const routes = require('../src/routes/admin.routes')
const { makeResponse } = require('./helpers')

describe('RF10 - Registro de administrador', () => {
  beforeEach(() => { jest.clearAllMocks() })

  test('crea usuario y perfil administrador con los cuatro datos y contraseña cifrada', async () => {
    db.query.mockImplementation((sql, params, cb) => {
      if (sql.startsWith('INSERT INTO usuario')) return cb(null, { insertId: 70 })
      if (sql.startsWith('INSERT INTO administrador')) return cb(null, { insertId: 12 })
      throw new Error(`Consulta inesperada: ${sql}`)
    })
    const res = makeResponse()
    await controller.createAdmin({ body: {
      Nombre: 'Admin de Prueba', Correo: 'ADMIN@PETCARD.CO', Usuario: 'admin.prueba', Contrasena: 'secreto-123'
    } }, res)

    expect(bcrypt.hash).toHaveBeenCalledWith('secreto-123', 10)
    expect(db.query.mock.calls[0][1]).toEqual(['Admin de Prueba', 'admin@petcard.co', 'admin.prueba', 'hashed-secret', 'administrador'])
    expect(db.query.mock.calls[1][1]).toEqual(['Administrador', null, 'Gestión del sistema', 70])
    expect(res.statusCode).toBe(201)
    expect(res.body).toMatchObject({ ID_administrador: 12, ID_usuario: 70, Usuario: 'admin.prueba', Rol: 'administrador' })
    expect(res.body).not.toHaveProperty('Contrasena')
  })

  test('valida los campos obligatorios antes de escribir', async () => {
    const res = makeResponse()
    await controller.createAdmin({ body: { Nombre: 'Admin' } }, res)
    expect(res.statusCode).toBe(400)
    expect(db.query).not.toHaveBeenCalled()
  })

  test('bloquea el registro público de roles elevados en la ruta de usuarios', async () => {
    const res = makeResponse()
    await userController.createUser({ body: { Nombre: 'Intruso', Correo: 'x@petcard.co', Contrasena: 'secreto-123', Rol: 'administrador' } }, res)
    expect(res.statusCode).toBe(403)
    expect(db.query).not.toHaveBeenCalled()
  })

  test.each(['cliente', 'veterinario'])('bloquea a %s en la ruta de creación', Rol => {
    const res = makeResponse()
    const next = jest.fn()
    verifyAdmin({ usuario: { Rol } }, res, next)
    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  test('la ruta POST requiere token y rol administrador', () => {
    const route = routes.stack.find(layer => layer.route?.path === '/' && layer.route.methods.post)?.route
    expect(route).toBeDefined()
    expect(route.stack.map(layer => layer.name)).toEqual(['verifyToken', 'verifyAdmin', 'createAdmin'])
  })
})
