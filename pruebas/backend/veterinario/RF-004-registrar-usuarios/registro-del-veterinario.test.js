// RF-004 · Registrar usuarios — rol VETERINARIO
// El veterinario NO se registra por sí mismo: su cuenta la crea el administrador y completa su perfil profesional
// (cargo y especialidad). Un veterinario sin ese perfil no debe aparecer al agendar citas.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, brecha, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const CUENTA_VET = {
  Nombre: 'Carlos', Apellido: 'Ruiz', Correo: 'carlos.vet@petcard.com',
  Telefono: '3001234567', Contrasena: 'Clave1234', Rol: 'veterinario'
}
const VETERINARIOS = [/FROM veterinario v JOIN usuario u/, [
  { ID_veterinario: 5, Cargo: 'Veterinario', Especialidad: 'Nutrición', Nombre: 'Dr. Pérez', Correo: 'vet@petcard.com', Telefono: '3001234567' }
]]

describe('RF-004 · Veterinario · no se registra por sí mismo', () => {
  brecha('crear una cuenta con rol veterinario exige sesión de administrador (hoy POST /usuarios es público y acepta cualquier rol)', async () => {
    mockDb([[/INSERT INTO usuario/, { insertId: 30 }], TODO_VACIO])
    const res = await request(app).post('/api/usuarios').send(CUENTA_VET)
    expect([401, 403]).toContain(res.status)
    expect(huboEscrituras()).toBe(false)
  })

  test('un veterinario con sesión tampoco puede crear cuentas de otros usuarios desde el panel de usuarios (PUT/DELETE son del administrador)', async () => {
    mockDb([TODO_VACIO])
    const editar = await request(app).put('/api/usuarios/12').set(auth('veterinario', 7)).send({ Nombre: 'X', Rol: 'veterinario' })
    const borrar = await request(app).delete('/api/usuarios/12').set(auth('veterinario', 7))
    expect(editar.status).toBe(403)
    expect(borrar.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })
})

describe('RF-004 · Veterinario · aparece al agendar citas solo si su perfil está completo', () => {
  test('la lista de veterinarios para agendar muestra cargo y especialidad', async () => {
    mockDb([VETERINARIOS])
    const res = await request(app).get('/api/veterinarios').set(auth('cliente', 9))
    expect(res.status).toBe(200)
    expect(res.body[0]).toMatchObject({ ID_veterinario: 5, Cargo: 'Veterinario', Especialidad: 'Nutrición' })
  })

  test('la lista sale de la tabla veterinario (quien no tiene perfil profesional no aparece)', async () => {
    mockDb([VETERINARIOS])
    await request(app).get('/api/veterinarios').set(auth('cliente', 9))
    expect(consultasQue(/FROM veterinario v JOIN usuario u/)[0][0]).toMatch(/FROM veterinario v\s+JOIN usuario u/)
  })

  brecha('un veterinario con cargo o especialidad vacíos no aparece en la lista de agendamiento (hoy la consulta no filtra vacíos)', async () => {
    mockDb([VETERINARIOS])
    await request(app).get('/api/veterinarios').set(auth('cliente', 9))
    const sql = consultasQue(/FROM veterinario v JOIN usuario u/)[0][0]
    expect(sql).toMatch(/Cargo[\s\S]*(IS NOT NULL|<>\s*'')/i)
    expect(sql).toMatch(/Especialidad[\s\S]*(IS NOT NULL|<>\s*'')/i)
  })
})
