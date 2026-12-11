// RF03 - Registro de mascotas
// Se crea el perfil de una mascota (nombre, especie, raza, edad, peso y fotografía), queda vinculado
// al cliente y se validan los datos obligatorios antes de guardar. POST /api/mascotas
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const MASCOTA = { ID_cliente: 3, Fecha_nacimiento: '2022-05-10', Nombre: 'Firulais', Especie: 'Perro', Sexo: 'Macho', Foto: 'foto.png', Raza: 'Criollo', Peso: 12 }
const INSERT_OK = [/INSERT INTO mascota/, { insertId: 21 }]
const registrar = (cuerpo, cabecera = auth('cliente', 2)) => request(app).post('/api/mascotas').set(cabecera).send(cuerpo)

describe('RF03 · Registro de mascotas', () => {
  describe('acceso', () => {
    test('401 sin sesión, sin tocar la base de datos', async () => {
      mockDb([INSERT_OK])
      const res = await request(app).post('/api/mascotas').send(MASCOTA)
      expect(res.status).toBe(401)
      expect(consultasQue(/INSERT INTO mascota/)).toHaveLength(0)
    })

    test.each([['cliente'], ['veterinario'], ['administrador']])('un %s con sesión puede registrar una mascota', async (rol) => {
      mockDb([INSERT_OK])
      expect((await registrar(MASCOTA, auth(rol))).status).toBe(200)
    })
  })

  describe('registro con todos los datos', () => {
    test('guarda nombre, especie, raza, fecha de nacimiento, peso y foto, vinculados al cliente', async () => {
      mockDb([INSERT_OK])
      const res = await registrar(MASCOTA)
      expect(res.status).toBe(200)
      const [sql, params] = consultasQue(/INSERT INTO mascota/)[0]
      expect(sql).toBe('INSERT INTO mascota (ID_cliente, Fecha_nacimiento, Nombre, Especie, Sexo, Foto, Raza, Peso) VALUES (?,?,?,?,?,?,?,?)')
      expect(params).toEqual([3, '2022-05-10', 'Firulais', 'Perro', 'Macho', 'foto.png', 'Criollo', 12])
    })

    test('responde con el id nuevo y los datos registrados', async () => {
      mockDb([INSERT_OK])
      const res = await registrar(MASCOTA)
      expect(res.body).toEqual({ ID_mascota: 21, ...MASCOTA })
    })

    test('la mascota queda asociada al cliente que se indicó', async () => {
      mockDb([INSERT_OK])
      await registrar({ ...MASCOTA, ID_cliente: 9 })
      expect(consultasQue(/INSERT INTO mascota/)[0][1][0]).toBe(9)
    })

    test('quita los espacios sobrantes del nombre antes de guardarlo', async () => {
      mockDb([INSERT_OK])
      const res = await registrar({ ...MASCOTA, Nombre: '  Luna  ' })
      expect(consultasQue(/INSERT INTO mascota/)[0][1][2]).toBe('Luna')
      expect(res.body.Nombre).toBe('Luna')
    })

    test('raza, foto y peso son opcionales', async () => {
      mockDb([INSERT_OK])
      const { Raza, Foto, Peso, ...minima } = MASCOTA
      expect((await registrar(minima)).status).toBe(200)
      expect((await registrar({ ...minima, Peso: '' })).status).toBe(200)
      expect((await registrar({ ...minima, Peso: null })).status).toBe(200)
    })

    test.each([['Hembra'], ['Macho']])('acepta el sexo %s', async (Sexo) => {
      mockDb([INSERT_OK])
      expect((await registrar({ ...MASCOTA, Sexo })).status).toBe(200)
    })

    test('acepta un peso con decimales (3.5 kg) y el máximo de 90 kg', async () => {
      mockDb([INSERT_OK])
      expect((await registrar({ ...MASCOTA, Peso: 3.5 })).status).toBe(200)
      expect((await registrar({ ...MASCOTA, Peso: 90 })).status).toBe(200)
    })
  })

  describe('validación de datos obligatorios (400, sin guardar nada)', () => {
    test.each([
      ['sin nombre', { Nombre: undefined }, /nombre/i],
      ['nombre vacío', { Nombre: '' }, /nombre/i],
      ['nombre de una letra', { Nombre: 'A' }, /nombre/i],
      ['nombre de 31 letras', { Nombre: 'A'.repeat(31) }, /nombre/i],
      ['nombre con números', { Nombre: 'Rex2' }, /nombre/i],
      ['nombre con símbolos', { Nombre: 'Rex!' }, /nombre/i],
      ['sin sexo', { Sexo: undefined }, /sexo/i],
      ['sexo que no existe', { Sexo: 'Otro' }, /sexo/i],
      ['peso en cero', { Peso: 0 }, /peso/i],
      ['peso negativo', { Peso: -2 }, /peso/i],
      ['peso que no es número', { Peso: 'pesado' }, /peso/i],
      ['peso de más de 90 kg', { Peso: 91 }, /90/]
    ])('%s', async (_caso, cambios, mensaje) => {
      mockDb([INSERT_OK])
      const res = await registrar({ ...MASCOTA, ...cambios })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(mensaje)
      expect(consultasQue(/INSERT INTO mascota/)).toHaveLength(0)
    })

    test('acepta nombres con tildes, ñ y espacios (Doña Peluza)', async () => {
      mockDb([INSERT_OK])
      expect((await registrar({ ...MASCOTA, Nombre: 'Doña Peluza' })).status).toBe(200)
    })
  })

  test('500 si falla la base de datos', async () => {
    mockDb([[/INSERT INTO mascota/, falla('BD caída')]])
    const res = await registrar(MASCOTA)
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('BD caída')
  })

  // Lo que pide la historia de usuario y esta versión del sistema todavía no hace
  test.todo('Alergias: el perfil de la mascota debería guardar sus alergias (la tabla mascota no tiene ese campo)')
  test.todo('Edad: se guarda la fecha de nacimiento, pero el servidor no valida que sea una fecha real ni que no sea futura')
  test.todo('Cliente correcto: el servidor debería rechazar (403) que un cliente registre una mascota a nombre de otro ID_cliente')
  test.todo('Cliente inexistente: debería responder 400 si el ID_cliente no existe (hoy lo decide la clave foránea de la base de datos)')
})
