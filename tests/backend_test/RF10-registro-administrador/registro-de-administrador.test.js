// RF10 - Registro de administrador (pruebas de Diego)
// Un administrador con sesión crea otra cuenta de administrador: POST /api/administradores
// con nombre, correo, usuario y contraseña. Se crea el usuario y su perfil de administrador.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const bcrypt = require('bcrypt')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const NUEVO = { Nombre: 'Admin de Prueba', Correo: 'ADMIN@PETCARD.CO', Usuario: 'admin.prueba', Contrasena: 'secreto-123' }
const USUARIO_OK = [/INSERT INTO usuario/, { insertId: 70 }]
const PERFIL_OK = [/INSERT INTO administrador/, { insertId: 12 }]
const crear = (cuerpo = NUEVO, rol = 'administrador') => request(app).post('/api/administradores').set(auth(rol)).send(cuerpo)

describe('RF10 · Registro de administrador (POST /api/administradores)', () => {
  describe('registro exitoso', () => {
    test('crea usuario y perfil administrador con los cuatro datos (201)', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      const res = await crear()
      expect(res.status).toBe(201)
      const [nombre, correo, usuario, hash, rol] = consultasQue(/INSERT INTO usuario/)[0][1]
      expect([nombre, correo, usuario, rol]).toEqual(['Admin de Prueba', 'admin@petcard.co', 'admin.prueba', 'administrador'])
      expect(consultasQue(/INSERT INTO administrador/)[0][1]).toEqual(['Administrador', null, 'Gestión del sistema', 70])
      expect(hash).toBeDefined()
    })

    test('la contraseña se guarda cifrada (bcrypt), nunca en texto plano', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      await crear()
      const hash = consultasQue(/INSERT INTO usuario/)[0][1][3]
      expect(hash).not.toBe('secreto-123')
      expect(await bcrypt.compare('secreto-123', hash)).toBe(true)
    })

    test('responde con los datos de la cuenta pero SIN la contraseña', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      const res = await crear()
      expect(res.body).toMatchObject({ ID_administrador: 12, ID_usuario: 70, Usuario: 'admin.prueba', Rol: 'administrador' })
      expect(res.body).not.toHaveProperty('Contrasena')
    })

    test('respeta cargo, área y permisos si se envían', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      await crear({ ...NUEVO, Cargo: 'Gerente', Area: 'Operaciones', Permisos: 'todos' })
      expect(consultasQue(/INSERT INTO administrador/)[0][1]).toEqual(['Gerente', 'Operaciones', 'todos', 70])
    })
  })

  describe('validaciones antes de escribir', () => {
    test.each(['Nombre', 'Correo', 'Usuario', 'Contrasena'])('400 si falta %s (y no escribe en la BD)', async (campo) => {
      mockDb([USUARIO_OK, PERFIL_OK])
      const res = await crear({ ...NUEVO, [campo]: undefined })
      expect(res.status).toBe(400)
      expect(consultasQue(/INSERT INTO/)).toHaveLength(0)
    })

    test('400 si el usuario son solo espacios', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      expect((await crear({ ...NUEVO, Usuario: '   ' })).status).toBe(400)
    })

    test('400 si el correo no tiene formato válido', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      const res = await crear({ ...NUEVO, Correo: 'admin-petcard' })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/correo/)
    })

    test('400 si la contraseña tiene menos de 8 caracteres', async () => {
      mockDb([USUARIO_OK, PERFIL_OK])
      const res = await crear({ ...NUEVO, Contrasena: '1234567' })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/8 caracteres/)
    })
  })

  describe('errores de la base de datos', () => {
    test('409 si el correo o el usuario ya están registrados', async () => {
      mockDb([[/INSERT INTO usuario/, falla('duplicate key')], PERFIL_OK])
      const res = await crear()
      expect(res.status).toBe(409)
      expect(consultasQue(/INSERT INTO administrador/)).toHaveLength(0)
    })

    test('si falla el perfil de administrador, se borra el usuario creado (500)', async () => {
      mockDb([USUARIO_OK, [/INSERT INTO administrador/, falla('fallo')], [/DELETE FROM usuario/, { affectedRows: 1 }]])
      const res = await crear()
      expect(res.status).toBe(500)
      expect(consultasQue(/DELETE FROM usuario/)[0][1]).toEqual([70])
    })
  })
})
