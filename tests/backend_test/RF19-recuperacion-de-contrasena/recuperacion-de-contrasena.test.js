// RF19 - Recuperación de contraseña
//   POST /api/auth/forgot-password  →  POST /api/auth/reset-password  →  POST /api/auth/login
// Las pruebas test.failing documentan DEFECTOS: hoy "pasan" porque el sistema no cumple.
// Cuando se corrija el código, Jest las marcará en rojo: ahí se cambian a test().
jest.mock('express-rate-limit', () => () => (req, res, next) => next())
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const db = require('../../../backend/src/config/database')
const mailer = require('../../../backend/mailer')
const app = require('../helpers/app')

const CLAVE_VIEJA = 'ClaveVieja1!'
const CLAVE_NUEVA = 'ClaveNueva2!'
const ANA = 'ana@gmail.com'
const LUIS = 'luis@gmail.com'
let usuarios

// Base de datos en memoria: permite probar el ciclo completo hasta volver a iniciar sesión
beforeEach(() => {
  usuarios = [
    { ID_usuario: 1, Nombre: 'Ana', Correo: ANA, Rol: 'cliente', Contrasena: bcrypt.hashSync(CLAVE_VIEJA, 4) },
    { ID_usuario: 2, Nombre: 'Luis', Correo: LUIS, Rol: 'administrador', Contrasena: bcrypt.hashSync(CLAVE_VIEJA, 4) }
  ]
  db.query.mockImplementation((sql, params, cb) => {
    if (/^\s*UPDATE/i.test(sql)) {
      usuarios.find(u => u.ID_usuario === params[1]).Contrasena = params[0]
      return cb(null, { affectedRows: 1 })
    }
    cb(null, usuarios.filter(u => u.Correo === params[0]))
  })
  mailer.enviarCorreoRecuperacion.mockResolvedValue({ success: true })
})
afterEach(() => jest.restoreAllMocks())

const solicitar = (Correo) => request(app).post('/api/auth/forgot-password').send({ Correo })
const restablecer = (cuerpo) => request(app).post('/api/auth/reset-password').send(cuerpo)
const iniciarSesion = (Correo, Contrasena) => request(app).post('/api/auth/login').send({ Correo, Contrasena })
const pedirCodigo = async (correo = ANA) => {
  await solicitar(correo)
  return mailer.enviarCorreoRecuperacion.mock.calls.at(-1)[1]
}

describe('RF19 · Solicitar la recuperación', () => {
  test.each([['cliente', ANA], ['administrador', LUIS]])('CP-01: un %s registrado recibe un token de 6 dígitos', async (_, correo) => {
    const codigo = await pedirCodigo(correo)
    expect(codigo).toMatch(/^\d{6}$/)
    expect(mailer.enviarCorreoRecuperacion).toHaveBeenCalledWith(correo, codigo)
  })

  test('CP-02: sin correo responde 400', async () => {
    expect((await solicitar('')).status).toBe(400)
  })

  test('CP-03: un correo no registrado recibe la misma respuesta y no se envía nada', async () => {
    const noExiste = await solicitar('nadie@gmail.com')
    expect(mailer.enviarCorreoRecuperacion).not.toHaveBeenCalled()
    const existe = await solicitar(ANA)
    expect(noExiste.status).toBe(existe.status)
    expect(noExiste.body).toEqual(existe.body)
  })

  test('CP-04: la respuesta no incluye el token', async () => {
    const res = await solicitar(ANA)
    const codigo = mailer.enviarCorreoRecuperacion.mock.calls.at(-1)[1]
    expect(JSON.stringify(res.body)).not.toContain(codigo)
  })
})

describe('RF19 · Token temporal inválido o vencido', () => {
  test('CP-05: un token inventado no sirve', async () => {
    const res = await restablecer({ Correo: ANA, codigo: '000000', nuevaContrasena: CLAVE_NUEVA })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/invalido/)
  })

  test.each([
    ['4 min 59 s', 299000, 200],
    ['5 min y 1 ms', 300001, 400]
  ])('CP-06: a los %s responde según la vigencia', async (_, avance, estado) => {
    const ahora = Date.now()
    const reloj = jest.spyOn(Date, 'now').mockReturnValue(ahora)
    const codigo = await pedirCodigo()
    reloj.mockReturnValue(ahora + avance)
    const res = await restablecer({ Correo: ANA, codigo, nuevaContrasena: CLAVE_NUEVA })
    expect(res.status).toBe(estado)
  })

  test('CP-07: el token es de un solo uso', async () => {
    const codigo = await pedirCodigo()
    const datos = { Correo: ANA, codigo, nuevaContrasena: CLAVE_NUEVA }
    expect((await restablecer(datos)).status).toBe(200)
    expect((await restablecer(datos)).status).toBe(400)
  })
})

describe('RF19 · Definir la nueva contraseña y volver a iniciar sesión', () => {
  test('CP-08: entra con la clave nueva y ya no con la anterior', async () => {
    const codigo = await pedirCodigo()
    expect((await restablecer({ Correo: ANA, codigo, nuevaContrasena: CLAVE_NUEVA })).status).toBe(200)
    expect((await iniciarSesion(ANA, CLAVE_NUEVA)).status).toBe(200)
    expect((await iniciarSesion(ANA, CLAVE_VIEJA)).status).toBe(401)
  })

  test('CP-09: la contraseña se guarda cifrada y no se devuelve', async () => {
    const codigo = await pedirCodigo()
    const res = await restablecer({ Correo: ANA, codigo, nuevaContrasena: CLAVE_NUEVA })
    expect(usuarios[0].Contrasena).not.toBe(CLAVE_NUEVA)
    expect(await bcrypt.compare(CLAVE_NUEVA, usuarios[0].Contrasena)).toBe(true)
    expect(JSON.stringify(res.body)).not.toContain(CLAVE_NUEVA)
  })

  test('CP-10: rechaza una clave de menos de 6 caracteres', async () => {
    const codigo = await pedirCodigo()
    expect((await restablecer({ Correo: ANA, codigo, nuevaContrasena: '12345' })).status).toBe(400)
  })

  test('CP-11: el token de Ana no cambia la cuenta de Luis', async () => {
    const codigo = await pedirCodigo(ANA)
    const antes = usuarios.map(u => u.Contrasena)
    const res = await restablecer({ Correo: LUIS, codigo, nuevaContrasena: CLAVE_NUEVA })
    expect(res.status).toBe(400)
    expect(usuarios.map(u => u.Contrasena)).toEqual(antes)
  })
})

describe('RF19 · Defectos de seguridad encontrados', () => {
  test.failing('DEF-01: debe exigir el correo junto con el token', async () => {
    const codigo = await pedirCodigo()
    expect((await restablecer({ codigo, nuevaContrasena: CLAVE_NUEVA })).status).toBe(400)
  })

  test.failing('DEF-02: pedir un token nuevo debe anular el anterior', async () => {
    jest.spyOn(Math, 'random').mockReturnValueOnce(0.1).mockReturnValueOnce(0.2)
    const anterior = await pedirCodigo()
    await pedirCodigo()
    expect((await restablecer({ Correo: ANA, codigo: anterior, nuevaContrasena: CLAVE_NUEVA })).status).toBe(400)
  })

  test.failing('DEF-03: el token no debe escribirse en los logs', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {})
    const codigo = await pedirCodigo()
    expect(log.mock.calls.flat().join(' ')).not.toContain(codigo)
  })

  test.failing('DEF-04: el token no debe generarse con Math.random (es predecible)', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0)
    expect(await pedirCodigo()).not.toBe('100000')
  })

  test.failing('DEF-05: la clave nueva debe cumplir las reglas del registro', async () => {
    const codigo = await pedirCodigo()
    expect((await restablecer({ Correo: ANA, codigo, nuevaContrasena: 'aaaaaa' })).status).toBe(400)
  })
})
