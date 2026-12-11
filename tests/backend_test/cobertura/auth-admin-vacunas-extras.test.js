// Cobertura · Casos que faltaban en login, recuperación de contraseña, administradores,
// usuarios y vacunas (errores inesperados y ramas poco comunes).
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const app = require('../helpers/app')
const { enviarCorreoRecuperacion } = require('../../../backend/mailer')
const { crearNotificacionAutomatica } = require('../../../backend/src/services/notification.service')
const { authorizeVaccine } = require('../../../backend/src/controllers/vaccine.controller')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const esperar = () => new Promise(r => setImmediate(r))
const lanza = (msg) => () => { throw new Error(msg) }

beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => {}); jest.spyOn(console, 'log').mockImplementation(() => {}) })
afterEach(() => jest.restoreAllMocks())

describe('Login · error inesperado', () => {
  test.each([['/api/auth/login'], ['/api/auth/login-admin']])('%s responde 500 si la consulta lanza una excepción', async (url) => {
    mockDb([[/FROM usuario WHERE Correo/, lanza('boom')]])
    const res = await request(app).post(url).send({ Correo: 'a@b.co', Contrasena: 'x' })
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Error al procesar el login')
  })
})

describe('Recuperación de contraseña · fallos de correo y de cifrado', () => {
  test('si el correo no se pudo enviar, igual responde lo mismo; y si falla el cifrado al restablecer → 500', async () => {
    mockDb([[/FROM usuario WHERE Correo/, [{ ID_usuario: 5, Nombre: 'Ana' }]]])
    enviarCorreoRecuperacion.mockResolvedValue({ success: false, error: 'SMTP caído' })

    const forgot = await request(app).post('/api/auth/forgot-password').send({ Correo: 'a@b.co' })
    expect(forgot.status).toBe(200)
    expect(console.error).toHaveBeenCalledWith('Error enviando correo:', 'SMTP caído')

    const codigo = enviarCorreoRecuperacion.mock.calls[0][1]
    jest.spyOn(bcrypt, 'hash').mockRejectedValueOnce(new Error('sin memoria'))
    const reset = await request(app).post('/api/auth/reset-password').send({ codigo, nuevaContrasena: 'Nueva#123' })
    expect(reset.status).toBe(500)
    expect(reset.body.error).toBe('Error al actualizar contrasena')
  })
})

describe('Administradores y usuarios · fallo al cifrar la contraseña', () => {
  test('POST /api/administradores responde 500 si bcrypt falla', async () => {
    jest.spyOn(bcrypt, 'hash').mockRejectedValueOnce(new Error('x'))
    const res = await request(app).post('/api/administradores').set(auth('administrador'))
      .send({ Nombre: 'Ana', Correo: 'ana@correo.co', Usuario: 'ana', Contrasena: 'Clave#1234' })
    expect(res.status).toBe(500)
    expect(res.body.error).toMatch(/proteger la contraseña/)
  })

  test('POST /api/usuarios responde 500 si bcrypt falla', async () => {
    jest.spyOn(bcrypt, 'hash').mockRejectedValueOnce(new Error('x'))
    const res = await request(app).post('/api/usuarios').send({
      Nombre: 'Ana', Apellido: 'Pérez', Correo: 'ana@correo.co', Telefono: '3001234567',
      Contrasena: 'Clave#1234', Direccion: 'Calle 1 # 2-3', Rol: 'cliente'
    })
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Error al encriptar la contrasena')
  })
})

describe('Vacunas', () => {
  const BASE = { ID_mascota: 7, ID_servicio: 2, Nombre_vacuna: 'Rabia', Lote: 'L1', ID_veterinario: 4, Proxima_dosis: '2027-01-10' }
  const reglas = [
    [/INSERT INTO carnetvacunas/, { insertId: 50 }],
    [/INSERT INTO veterinario_carnetvacunas/, {}],
    [/FROM mascota m JOIN cliente c/, [{ ID_usuario: 9, Nombre_mascota: 'Rex' }]]
  ]

  test('si falla la notificación al dueño, la vacuna se registra igual', async () => {
    mockDb(reglas)
    crearNotificacionAutomatica.mockRejectedValueOnce(new Error('sin aviso'))
    const res = await request(app).post('/api/vacunas').set(auth('administrador')).send({ ...BASE, Fecha_aplicacion: '2026-12-01' })
    await esperar()
    expect(res.status).toBe(201)
    expect(console.error).toHaveBeenCalledWith('Error creando notificacion de vacuna:', 'sin aviso')
  })

  test('vacuna programada: el aviso dice "programada"', async () => {
    mockDb(reglas)
    crearNotificacionAutomatica.mockResolvedValue({})
    await request(app).post('/api/vacunas').set(auth('administrador')).send(BASE)
    await esperar()
    expect(crearNotificacionAutomatica.mock.calls[0][1]).toContain('programada')
  })

  test('authorizeVaccine rechaza a quien no es veterinario ni administrador', () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
    const next = jest.fn()
    authorizeVaccine({ usuario: { Rol: 'cliente' }, params: { id: 1 } }, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  test('authorizeVaccine rechaza a un veterinario sin perfil cargado', () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
    authorizeVaccine({ usuario: { Rol: 'veterinario' }, params: { id: 1 } }, res, jest.fn())
    expect(res.status).toHaveBeenCalledWith(403)
  })
})