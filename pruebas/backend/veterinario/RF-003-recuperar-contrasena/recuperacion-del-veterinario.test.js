// RF-003 · Recuperar contraseña — rol VETERINARIO
// El veterinario recupera su contraseña por sí mismo (sin sesión y sin depender del administrador):
// correo → código de 6 dígitos (vence a los 5 min, un solo uso) → nueva contraseña cifrada con bcrypt.
jest.mock('express-rate-limit', () => () => (req, res, next) => next())
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const app = require('@pruebas/helpers/app')
const mailer = require('@backend/mailer')
const { mockDb, consultasQue, congelarFecha } = require('@pruebas/helpers/pruebas')

const CORREO = 'vet@petcard.com'
const USUARIO_VET = [/SELECT ID_usuario, Nombre, Telefono FROM usuario WHERE Correo/, [{ ID_usuario: 7, Nombre: 'Dr. Pérez', Telefono: '3001234567' }]]
const SIN_USUARIO = [/SELECT ID_usuario, Nombre, Telefono FROM usuario WHERE Correo/, []]
const ACTUALIZAR_OK = [/UPDATE usuario SET Contrasena/, { affectedRows: 1 }]

beforeEach(() => mailer.enviarCorreoRecuperacion.mockResolvedValue({ success: true }))

const pedirCodigo = async (correo = CORREO) => {
  await request(app).post('/api/auth/forgot-password').send({ Correo: correo })
  return mailer.enviarCorreoRecuperacion.mock.calls.at(-1)?.[1]
}
const restablecer = (cuerpo) => request(app).post('/api/auth/reset-password').send(cuerpo)

describe('RF-003 · Veterinario · solicitar el código', () => {
  test('recibe por correo un código de 6 dígitos, sin necesidad de estar autenticado', async () => {
    mockDb([USUARIO_VET])
    const codigo = await pedirCodigo()
    expect(codigo).toMatch(/^\d{6}$/)
    expect(mailer.enviarCorreoRecuperacion).toHaveBeenCalledWith(CORREO, codigo)
  })

  test('muestra el mismo mensaje exista o no el correo (no revela qué cuentas hay)', async () => {
    mockDb([USUARIO_VET])
    const existe = await request(app).post('/api/auth/forgot-password').send({ Correo: CORREO })
    mockDb([SIN_USUARIO])
    const noExiste = await request(app).post('/api/auth/forgot-password').send({ Correo: 'nadie@petcard.com' })
    expect(existe.status).toBe(200)
    expect(noExiste.status).toBe(200)
    expect(noExiste.body).toEqual(existe.body)
  })

  test('si el correo no existe no se envía ningún código', async () => {
    mockDb([SIN_USUARIO])
    await pedirCodigo('nadie@petcard.com')
    expect(mailer.enviarCorreoRecuperacion).not.toHaveBeenCalled()
  })
})

describe('RF-003 · Veterinario · definir la nueva contraseña', () => {
  test('con el código correcto guarda la contraseña CIFRADA con bcrypt (no en texto plano)', async () => {
    mockDb([USUARIO_VET, ACTUALIZAR_OK])
    const codigo = await pedirCodigo()
    const res = await restablecer({ codigo, nuevaContrasena: 'NuevaClave1' })
    expect(res.status).toBe(200)
    const [hash, idUsuario] = consultasQue(/UPDATE usuario SET Contrasena/)[0][1]
    expect(idUsuario).toBe(7)
    expect(hash).not.toBe('NuevaClave1')
    expect(hash).toMatch(/^\$2[aby]\$/)
    expect(await bcrypt.compare('NuevaClave1', hash)).toBe(true)
  })

  test('el código es de un solo uso', async () => {
    mockDb([USUARIO_VET, ACTUALIZAR_OK])
    const codigo = await pedirCodigo()
    expect((await restablecer({ codigo, nuevaContrasena: 'NuevaClave1' })).status).toBe(200)
    const segundo = await restablecer({ codigo, nuevaContrasena: 'OtraClave22' })
    expect(segundo.status).toBe(400)
    expect(consultasQue(/UPDATE usuario SET Contrasena/)).toHaveLength(1)
  })

  test('un código inventado se rechaza y no cambia nada', async () => {
    mockDb([ACTUALIZAR_OK])
    const res = await restablecer({ codigo: '000000', nuevaContrasena: 'NuevaClave1' })
    expect(res.status).toBe(400)
    expect(consultasQue(/UPDATE usuario/)).toHaveLength(0)
  })

  test('la nueva contraseña debe tener mínimo 6 caracteres', async () => {
    mockDb([USUARIO_VET, ACTUALIZAR_OK])
    const codigo = await pedirCodigo()
    const res = await restablecer({ codigo, nuevaContrasena: '12345' })
    expect(res.status).toBe(400)
    expect(consultasQue(/UPDATE usuario/)).toHaveLength(0)
  })

  describe('vencimiento a los 5 minutos', () => {
    beforeEach(congelarFecha)
    afterEach(() => jest.useRealTimers())

    test('a los 4 minutos el código todavía sirve', async () => {
      mockDb([USUARIO_VET, ACTUALIZAR_OK])
      const codigo = await pedirCodigo()
      jest.setSystemTime(Date.now() + 4 * 60 * 1000)
      expect((await restablecer({ codigo, nuevaContrasena: 'NuevaClave1' })).status).toBe(200)
    })

    test('pasados los 5 minutos el código vence y no cambia la contraseña', async () => {
      mockDb([USUARIO_VET, ACTUALIZAR_OK])
      const codigo = await pedirCodigo()
      jest.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000)
      const res = await restablecer({ codigo, nuevaContrasena: 'NuevaClave1' })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/expirado/i)
      expect(consultasQue(/UPDATE usuario/)).toHaveLength(0)
    })
  })
})
