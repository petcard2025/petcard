// Cobertura · Controladores básicos: clientes, veterinarios, servicios y usuarios.
// Cada endpoint se prueba por la API: camino feliz y error de base de datos (500).
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const ADMIN = auth('administrador')

describe('Clientes', () => {
  test('GET /api/clientes lista los clientes (admin)', async () => {
    mockDb([[/FROM cliente c JOIN usuario/, [{ ID_cliente: 1 }]]])
    const res = await request(app).get('/api/clientes').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ ID_cliente: 1 }])
  })

  test('GET /api/clientes responde 500 si falla la BD', async () => {
    mockDb([[/FROM cliente c JOIN usuario/, falla('BD caída')]])
    const res = await request(app).get('/api/clientes').set(ADMIN)
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('BD caída')
  })

  test('POST /api/clientes vincula un usuario como cliente', async () => {
    mockDb([[/INSERT INTO cliente/, { insertId: 9 }]])
    const res = await request(app).post('/api/clientes').send({ Direccion: 'Calle 1', ID_usuario: 4 })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ID_cliente: 9, Direccion: 'Calle 1', ID_usuario: 4 })
    expect(consultasQue(/INSERT INTO cliente/)[0][1]).toEqual(['Calle 1', 4])
  })

  test('POST /api/clientes responde 500 si falla la BD', async () => {
    mockDb([[/INSERT INTO cliente/, falla('duplicado')]])
    const res = await request(app).post('/api/clientes').send({ Direccion: 'x', ID_usuario: 4 })
    expect(res.status).toBe(500)
  })

  test('GET /api/clientes/usuario/:id busca el cliente por usuario', async () => {
    mockDb([[/FROM cliente WHERE ID_usuario/, [{ ID_cliente: 2 }]]])
    const res = await request(app).get('/api/clientes/usuario/7').set(auth('cliente', 7))
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ ID_cliente: 2 }])
    expect(consultasQue(/FROM cliente WHERE/)[0][1]).toEqual(['7'])
  })

  test('GET /api/clientes/usuario/:id responde 500 si falla la BD', async () => {
    mockDb([[/FROM cliente WHERE ID_usuario/, falla('x')]])
    const res = await request(app).get('/api/clientes/usuario/7').set(auth('cliente', 7))
    expect(res.status).toBe(500)
  })
})

describe('Veterinarios', () => {
  test('GET /api/veterinarios lista los veterinarios', async () => {
    mockDb([[/FROM veterinario v JOIN usuario/, [{ ID_veterinario: 1, Nombre: 'Ana' }]]])
    const res = await request(app).get('/api/veterinarios').set(auth('cliente'))
    expect(res.status).toBe(200)
    expect(res.body[0].Nombre).toBe('Ana')
  })

  test('GET /api/veterinarios responde 500 si falla la BD', async () => {
    mockDb([[/FROM veterinario v JOIN usuario/, falla('x')]])
    const res = await request(app).get('/api/veterinarios').set(auth('cliente'))
    expect(res.status).toBe(500)
  })
})

describe('Servicios (CRUD tal como está implementado hoy)', () => {
  const SERVICIO = { Nombre: 'Baño', Descripcion: 'd', Categoria: 'Estética', Precio: 30000 }

  test('GET lista los servicios (público)', async () => {
    mockDb([[/FROM servicio/, [{ ID_servicio: 1 }]]])
    const res = await request(app).get('/api/servicios')
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ ID_servicio: 1 }])
  })

  test('GET responde 500 si falla la BD', async () => {
    mockDb([[/FROM servicio/, falla('x')]])
    expect((await request(app).get('/api/servicios')).status).toBe(500)
  })

  test('POST crea un servicio y devuelve su id', async () => {
    mockDb([[/INSERT INTO servicio/, { insertId: 5 }]])
    const res = await request(app).post('/api/servicios').set(ADMIN).send(SERVICIO)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ID_servicio: 5, ...SERVICIO })
  })

  test('POST responde 500 si falla la BD', async () => {
    mockDb([[/INSERT INTO servicio/, falla('x')]])
    expect((await request(app).post('/api/servicios').set(ADMIN).send(SERVICIO)).status).toBe(500)
  })

  test('PUT actualiza un servicio', async () => {
    mockDb([[/UPDATE servicio/, {}]])
    const res = await request(app).put('/api/servicios/5').set(ADMIN).send(SERVICIO)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Servicio actualizado' })
    expect(consultasQue(/UPDATE servicio/)[0][1].at(-1)).toBe('5')
  })

  test('PUT responde 500 si falla la BD', async () => {
    mockDb([[/UPDATE servicio/, falla('x')]])
    expect((await request(app).put('/api/servicios/5').set(ADMIN).send(SERVICIO)).status).toBe(500)
  })

  test('DELETE elimina un servicio', async () => {
    mockDb([[/DELETE FROM servicio/, {}]])
    const res = await request(app).delete('/api/servicios/5').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Servicio eliminado' })
  })

  test('DELETE responde 500 si falla la BD', async () => {
    mockDb([[/DELETE FROM servicio/, falla('x')]])
    expect((await request(app).delete('/api/servicios/5').set(ADMIN)).status).toBe(500)
  })
})

describe('Usuarios (admin)', () => {
  test('GET /api/usuarios lista los usuarios', async () => {
    mockDb([[/FROM usuario/, [{ ID_usuario: 1 }]]])
    const res = await request(app).get('/api/usuarios').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ ID_usuario: 1 }])
  })

  test('GET /api/usuarios responde 500 si falla la BD', async () => {
    mockDb([[/FROM usuario/, falla('x')]])
    expect((await request(app).get('/api/usuarios').set(ADMIN)).status).toBe(500)
  })

  test('PUT /api/usuarios/:id actualiza nombre y rol', async () => {
    mockDb([[/UPDATE usuario SET Nombre/, {}]])
    const res = await request(app).put('/api/usuarios/3').set(ADMIN).send({ Nombre: 'Nuevo', Rol: 'cliente' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Usuario actualizado' })
    expect(consultasQue(/UPDATE usuario/)[0][1]).toEqual(['Nuevo', 'cliente', '3'])
  })

  test('PUT /api/usuarios/:id responde 500 si falla la BD', async () => {
    mockDb([[/UPDATE usuario/, falla('x')]])
    expect((await request(app).put('/api/usuarios/3').set(ADMIN).send({})).status).toBe(500)
  })

  test('DELETE /api/usuarios/:id elimina el usuario', async () => {
    mockDb([[/DELETE FROM usuario/, {}]])
    const res = await request(app).delete('/api/usuarios/3').set(ADMIN)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Usuario eliminado' })
  })

  test('DELETE /api/usuarios/:id responde 500 si falla la BD', async () => {
    mockDb([[/DELETE FROM usuario/, falla('x')]])
    expect((await request(app).delete('/api/usuarios/3').set(ADMIN)).status).toBe(500)
  })
})
