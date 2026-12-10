// RF-017 · Gestionar usuarios — rol VETERINARIO
// El veterinario no accede al módulo de usuarios: su cuenta y su perfil profesional (cargo y especialidad)
// los gestiona el administrador.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, huboEscrituras, TODO_VACIO } = require('@pruebas/helpers/pruebas')

beforeEach(() => mockDb([TODO_VACIO]))
const comoVet = (metodo, ruta) => request(app)[metodo](ruta).set(auth('veterinario', 7))

describe('RF-017 · Veterinario · sin acceso al módulo de usuarios', () => {
  test('no ve la lista de usuarios (403)', async () => {
    expect((await comoVet('get', '/api/usuarios')).status).toBe(403)
  })

  test('no edita, no cambia roles y no elimina cuentas (403 y sin escribir)', async () => {
    const editar = await comoVet('put', '/api/usuarios/12').send({ Nombre: 'X', Rol: 'veterinario' })
    const borrar = await comoVet('delete', '/api/usuarios/12')
    expect(editar.status).toBe(403)
    expect(borrar.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  test('no puede ver la lista de clientes ni de administradores (403)', async () => {
    expect((await comoVet('get', '/api/clientes')).status).toBe(403)
    expect((await comoVet('get', '/api/administradores')).status).toBe(403)
  })

  test('no existe ninguna ruta para que el veterinario edite su propio perfil profesional (404)', async () => {
    const res = await comoVet('put', '/api/veterinarios/5').send({ Cargo: 'Jefe', Especialidad: 'Cirugía' })
    expect(res.status).toBe(404)
    expect(huboEscrituras()).toBe(false)
  })
})
