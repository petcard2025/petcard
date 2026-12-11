// RF09 - Perfil digital de la mascota y del cliente
// Consultar el perfil del cliente y de sus mascotas, y modificar los datos de las mascotas.
// Rutas: GET /api/clientes/usuario/:id, GET /api/mascotas/cliente/:id, PUT /api/mascotas/:id, PUT /api/usuarios/:id
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const CLIENTE = auth('cliente', 7)
const CAMBIOS = { Fecha_nacimiento: '2022-05-10', Nombre: 'Firulais', Especie: 'Perro', Sexo: 'Macho', Foto: 'nueva.png', Raza: 'Criollo', Peso: 14 }

describe('RF09 · Perfil del cliente', () => {
  test('401 sin sesión', async () => {
    mockDb([[/FROM cliente/, []]])
    expect((await request(app).get('/api/clientes/usuario/7')).status).toBe(401)
    expect(consultasQue(/FROM cliente/)).toHaveLength(0)
  })

  test('el cliente consulta su perfil por el id de su usuario', async () => {
    mockDb([[/FROM cliente WHERE ID_usuario/, [{ ID_cliente: 3, Direccion: 'Calle 1 # 2-3', ID_usuario: 7 }]]])
    const res = await request(app).get('/api/clientes/usuario/7').set(CLIENTE)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ ID_cliente: 3, Direccion: 'Calle 1 # 2-3', ID_usuario: 7 }])
    expect(consultasQue(/FROM cliente WHERE ID_usuario/)[0][1]).toEqual(['7'])
  })

  test('si el usuario no tiene perfil de cliente devuelve una lista vacía', async () => {
    mockDb([[/FROM cliente WHERE ID_usuario/, []]])
    const res = await request(app).get('/api/clientes/usuario/99').set(CLIENTE)
    expect(res.body).toEqual([])
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[/FROM cliente WHERE ID_usuario/, falla('BD caída')]])
    expect((await request(app).get('/api/clientes/usuario/7').set(CLIENTE)).status).toBe(500)
  })

  test('el listado de todos los clientes es solo del administrador', async () => {
    mockDb([[/FROM cliente c JOIN usuario/, [{ ID_cliente: 3 }]]])
    expect((await request(app).get('/api/clientes').set(CLIENTE)).status).toBe(403)
    expect((await request(app).get('/api/clientes').set(auth('administrador'))).status).toBe(200)
  })

  test('modificar el nombre o el rol de un usuario (PUT /api/usuarios/:id) es solo del administrador', async () => {
    mockDb([[/UPDATE usuario/, {}]])
    const res = await request(app).put('/api/usuarios/7').set(CLIENTE).send({ Nombre: 'Otro', Rol: 'administrador' })
    expect(res.status).toBe(403)
    expect(consultasQue(/UPDATE usuario/)).toHaveLength(0)
  })
})

describe('RF09 · Perfil de las mascotas', () => {
  test('el cliente consulta solo las mascotas activas de su perfil', async () => {
    mockDb([[/FROM mascota WHERE ID_cliente/, [{ ID_mascota: 1, Nombre: 'Rex', Estado: 'activo' }]]])
    const res = await request(app).get('/api/mascotas/cliente/3').set(CLIENTE)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ ID_mascota: 1, Nombre: 'Rex', Estado: 'activo' }])
    const [sql, params] = consultasQue(/FROM mascota WHERE ID_cliente/)[0]
    expect(sql).toContain("Estado='activo'")
    expect(params).toEqual(['3'])
  })

  test('401 sin sesión al consultar las mascotas', async () => {
    mockDb([[/FROM mascota/, []]])
    expect((await request(app).get('/api/mascotas/cliente/3')).status).toBe(401)
  })

  test('el cliente modifica los datos de su mascota y se guardan en el id indicado', async () => {
    mockDb([[/UPDATE mascota/, { affectedRows: 1 }]])
    const res = await request(app).put('/api/mascotas/8').set(CLIENTE).send(CAMBIOS)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Mascota actualizada' })
    const [sql, params] = consultasQue(/UPDATE mascota/)[0]
    expect(sql).toBe('UPDATE mascota SET Fecha_nacimiento=?, Nombre=?, Especie=?, Sexo=?, Foto=?, Raza=?, Peso=? WHERE ID_mascota=?')
    expect(params).toEqual(['2022-05-10', 'Firulais', 'Perro', 'Macho', 'nueva.png', 'Criollo', 14, '8'])
  })

  test('el cambio de dueño no se puede hacer desde el perfil: el UPDATE no incluye ID_cliente', async () => {
    mockDb([[/UPDATE mascota/, { affectedRows: 1 }]])
    await request(app).put('/api/mascotas/8').set(CLIENTE).send({ ...CAMBIOS, ID_cliente: 99 })
    expect(consultasQue(/UPDATE mascota/)[0][0]).not.toMatch(/ID_cliente/)
  })

  test.each([
    ['nombre con números', { Nombre: 'Rex9' }],
    ['sexo inválido', { Sexo: 'X' }],
    ['peso negativo', { Peso: -1 }],
    ['peso de más de 90 kg', { Peso: 120 }]
  ])('rechaza (400) guardar con %s y no modifica nada', async (_caso, cambios) => {
    mockDb([[/UPDATE mascota/, {}]])
    const res = await request(app).put('/api/mascotas/8').set(CLIENTE).send({ ...CAMBIOS, ...cambios })
    expect(res.status).toBe(400)
    expect(consultasQue(/UPDATE mascota/)).toHaveLength(0)
  })

  test('500 si falla la base de datos al guardar', async () => {
    mockDb([[/UPDATE mascota/, falla('BD caída')]])
    expect((await request(app).put('/api/mascotas/8').set(CLIENTE).send(CAMBIOS)).status).toBe(500)
  })

  test('un cambio guardado se ve al volver a consultar el perfil', async () => {
    let peso = 12
    mockDb([
      [/UPDATE mascota/, (p, cb) => { peso = p[6]; cb(null, { affectedRows: 1 }) }],
      [/FROM mascota WHERE ID_cliente/, (p, cb) => cb(null, [{ ID_mascota: 8, Nombre: 'Firulais', Peso: peso }])]
    ])
    await request(app).put('/api/mascotas/8').set(CLIENTE).send({ ...CAMBIOS, Peso: 15 })
    const res = await request(app).get('/api/mascotas/cliente/3').set(CLIENTE)
    expect(res.body[0].Peso).toBe(15)
  })

  // Lo que pide la historia de usuario y esta versión del sistema todavía no hace
  test.todo('Solo sus datos: un cliente no debería poder consultar el perfil (GET /api/clientes/usuario/:id) de otro usuario; hoy cualquier sesión puede')
  test.todo('Solo sus datos: un cliente no debería poder modificar ni consultar las mascotas de otro cliente; hoy el servidor no compara el dueño')
  test.todo('Editar el perfil propio: el cliente debería poder cambiar su nombre, teléfono y preferencias; hoy PUT /api/usuarios/:id es solo del administrador')
})
