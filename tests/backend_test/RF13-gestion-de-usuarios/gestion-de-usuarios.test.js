// RF13 - Gestión de usuarios
// El administrador consulta, crea, actualiza y elimina usuarios; un usuario sin rol de
// administrador no puede hacerlo. Rutas: /api/usuarios y /api/administradores
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const ADMIN = auth('administrador', 1)
const NUEVO_CLIENTE = { Nombre: 'Ana', Apellido: 'Pérez', Correo: 'ana@correo.co', Telefono: '3001234567', Contrasena: 'Clave#1234', Direccion: 'Calle 1 # 2-3', Rol: 'cliente' }
const NUEVO_ADMIN = { Nombre: 'Luis', Correo: 'luis@correo.co', Usuario: 'luis', Contrasena: 'Clave#1234' }

describe('RF13 · Solo el administrador gestiona usuarios', () => {
  test.each([
    ['get', '/api/usuarios'],
    ['put', '/api/usuarios/5'],
    ['delete', '/api/usuarios/5'],
    ['post', '/api/administradores'],
    ['get', '/api/administradores']
  ])('401 sin sesión en %s %s', async (metodo, ruta) => {
    mockDb([[/usuario|administrador/, []]])
    const res = await request(app)[metodo](ruta).send({ Nombre: 'x', Rol: 'cliente' })
    expect(res.status).toBe(401)
    expect(consultasQue(/usuario|administrador/)).toHaveLength(0)
  })

  test.each([
    ['cliente', 'get', '/api/usuarios'],
    ['veterinario', 'get', '/api/usuarios'],
    ['cliente', 'put', '/api/usuarios/5'],
    ['veterinario', 'put', '/api/usuarios/5'],
    ['cliente', 'delete', '/api/usuarios/5'],
    ['veterinario', 'delete', '/api/usuarios/5'],
    ['cliente', 'post', '/api/administradores'],
    ['veterinario', 'post', '/api/administradores']
  ])('403 para un %s en %s %s, sin tocar la base de datos', async (rol, metodo, ruta) => {
    mockDb([[/usuario|administrador/, []]])
    const res = await request(app)[metodo](ruta).set(auth(rol, 2)).send({ ...NUEVO_ADMIN, Nombre: 'x', Rol: 'cliente' })
    expect(res.status).toBe(403)
    expect(consultasQue(/usuario|administrador/)).toHaveLength(0)
  })
})

describe('RF13 · Consultar usuarios', () => {
  test('el administrador ve la lista con nombre, correo, teléfono y rol', async () => {
    mockDb([[/FROM usuario/, [{ ID_usuario: 1, Nombre: 'Ana', Correo: 'a@b.co', Telefono: '300', Rol: 'cliente' }]]])
    const res = await request(app).get('/api/usuarios').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(1)
  })

  test('la consulta no pide la contraseña de nadie', async () => {
    mockDb([[/FROM usuario/, []]])
    await request(app).get('/api/usuarios').set(ADMIN)
    expect(consultasQue(/FROM usuario/)[0][0]).not.toMatch(/Contrasena/i)
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[/FROM usuario/, falla('BD caída')]])
    expect((await request(app).get('/api/usuarios').set(ADMIN)).status).toBe(500)
  })

  test('el administrador ve la lista de administradores', async () => {
    mockDb([[/FROM administrador a/, [{ ID_administrador: 1, Nombre: 'Luis' }]]])
    const res = await request(app).get('/api/administradores').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body[0].Nombre).toBe('Luis')
  })
})

describe('RF13 · Crear usuarios', () => {
  test('se crea un cliente con la contraseña cifrada y la respuesta no la devuelve', async () => {
    mockDb([[/INSERT INTO usuario/, { insertId: 31 }]])
    const res = await request(app).post('/api/usuarios').send(NUEVO_CLIENTE)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ID_usuario: 31, Nombre: 'Ana Pérez', Rol: 'cliente' })
    expect(res.body).not.toHaveProperty('Contrasena')
    const params = consultasQue(/INSERT INTO usuario/)[0][1]
    expect(params[4]).toMatch(/^\$2[aby]\$/)
    expect(params[4]).not.toBe('Clave#1234')
  })

  test.each([['administrador'], ['veterinario']])('el registro público no puede crear cuentas con rol %s (403)', async (Rol) => {
    mockDb([[/INSERT INTO usuario/, { insertId: 1 }]])
    const res = await request(app).post('/api/usuarios').send({ ...NUEVO_CLIENTE, Rol })
    expect(res.status).toBe(403)
    expect(consultasQue(/INSERT INTO usuario/)).toHaveLength(0)
  })

  test.each([['Nombre'], ['Correo'], ['Contrasena'], ['Rol']])('400 si falta %s', async (campo) => {
    mockDb([[/INSERT INTO usuario/, { insertId: 1 }]])
    const res = await request(app).post('/api/usuarios').send({ ...NUEVO_CLIENTE, [campo]: undefined })
    expect(res.status).toBe(400)
    expect(consultasQue(/INSERT INTO usuario/)).toHaveLength(0)
  })

  test.each([
    ['correo sin @', { Correo: 'ana.correo.co' }],
    ['teléfono de 9 números', { Telefono: '300123456' }],
    ['contraseña débil', { Contrasena: 'clave' }]
  ])('400 con %s', async (_caso, cambios) => {
    mockDb([[/INSERT INTO usuario/, { insertId: 1 }]])
    const res = await request(app).post('/api/usuarios').send({ ...NUEVO_CLIENTE, ...cambios })
    expect(res.status).toBe(400)
    expect(consultasQue(/INSERT INTO usuario/)).toHaveLength(0)
  })

  test('500 si el correo ya existe o falla la base de datos', async () => {
    mockDb([[/INSERT INTO usuario/, falla('duplicate key')]])
    expect((await request(app).post('/api/usuarios').send(NUEVO_CLIENTE)).status).toBe(500)
  })

  test('el administrador crea otro administrador: usuario + perfil, con rol administrador', async () => {
    mockDb([[/INSERT INTO usuario/, { insertId: 40 }], [/INSERT INTO administrador/, { insertId: 4 }]])
    const res = await request(app).post('/api/administradores').set(ADMIN).send(NUEVO_ADMIN)
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ ID_administrador: 4, ID_usuario: 40, Rol: 'administrador' })
    expect(res.body).not.toHaveProperty('Contrasena')
    expect(consultasQue(/INSERT INTO usuario/)[0][1][4]).toBe('administrador')
  })
})

describe('RF13 · Actualizar usuarios', () => {
  test('el administrador cambia nombre y rol del usuario indicado en la URL', async () => {
    mockDb([[/UPDATE usuario SET Nombre/, {}]])
    const res = await request(app).put('/api/usuarios/5').set(ADMIN).send({ Nombre: 'Nuevo Nombre', Rol: 'veterinario' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Usuario actualizado' })
    expect(consultasQue(/UPDATE usuario/)[0][1]).toEqual(['Nuevo Nombre', 'veterinario', '5'])
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[/UPDATE usuario/, falla('BD caída')]])
    expect((await request(app).put('/api/usuarios/5').set(ADMIN).send({ Nombre: 'x', Rol: 'cliente' })).status).toBe(500)
  })
})

describe('RF13 · Eliminar usuarios', () => {
  test('el administrador elimina el usuario indicado', async () => {
    mockDb([[/DELETE FROM usuario/, {}]])
    const res = await request(app).delete('/api/usuarios/5').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Usuario eliminado' })
    expect(consultasQue(/DELETE FROM usuario/)[0][1]).toEqual(['5'])
  })

  test('500 si falla la base de datos (por ejemplo, el usuario tiene registros asociados)', async () => {
    mockDb([[/DELETE FROM usuario/, falla('violates foreign key constraint')]])
    expect((await request(app).delete('/api/usuarios/5').set(ADMIN)).status).toBe(500)
  })

  // Lo que pide la historia de usuario y esta versión del sistema todavía no hace
  test.todo('Desactivar cuentas: debería existir un borrado lógico para usuarios (hoy DELETE borra la fila)')
  test.todo('Restablecer contraseñas: el administrador debería poder restablecer la contraseña de otro usuario (hoy solo existe la recuperación por código del propio usuario)')
  test.todo('Crear veterinarios: el administrador debería poder crear cuentas de veterinario (hoy POST /api/usuarios solo acepta clientes y /api/administradores solo administradores)')
  test.todo('Consultar un usuario por id: no existe GET /api/usuarios/:id')
  test.todo('Proteger al último administrador: debería rechazar que un administrador se elimine o se quite el rol a sí mismo')
})
