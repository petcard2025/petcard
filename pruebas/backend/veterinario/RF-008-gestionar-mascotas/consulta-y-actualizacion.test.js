// RF-008 · Gestionar mascotas — rol VETERINARIO
// Busca y consulta la ficha de cualquier mascota, actualiza los datos relacionados con el historial clínico
// y NO elimina mascotas. Los datos del dueño solo los ven el veterinario y el administrador.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, brecha, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const CATALOGO = [/FROM mascota m\s+LEFT JOIN cliente c/, [
  { ID_mascota: 3, Nombre: 'Firulais', Especie: 'perro', Raza: 'Criollo', Peso: 12, Nombre_dueno: 'Ana López' },
  { ID_mascota: 4, Nombre: 'Misu', Especie: 'Gato', Raza: 'Siamés', Peso: 4, Nombre_dueno: 'Luis Gómez' }
]]
const DATOS = { Nombre: 'Firulais', Especie: 'Perro', Sexo: 'Macho', Raza: 'Criollo', Peso: 13, Fecha_nacimiento: '2022-05-10' }

describe('RF-008 · Veterinario · consulta la ficha de cualquier mascota', () => {
  test('el catálogo trae las mascotas de TODOS los clientes, con el nombre del dueño', async () => {
    mockDb([CATALOGO])
    const res = await request(app).get('/api/mascotas/catalogo').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(res.body.map(m => m.Nombre_dueno)).toEqual(['Ana López', 'Luis Gómez'])
  })

  test('las mascotas inactivas (borrado lógico) no aparecen', async () => {
    mockDb([CATALOGO])
    await request(app).get('/api/mascotas/catalogo').set(auth('veterinario', 7))
    expect(consultasQue(/FROM mascota m/)[0][0]).toMatch(/<>\s*'inactivo'/)
  })

  test('puede ver las mascotas activas de un cliente', async () => {
    mockDb([[/FROM mascota WHERE ID_cliente=\?/, [{ ID_mascota: 3, Nombre: 'Firulais' }]]])
    const res = await request(app).get('/api/mascotas/cliente/2').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
    expect(consultasQue(/FROM mascota WHERE ID_cliente/)[0][0]).toMatch(/Estado='activo'/)
  })

  test('la lista completa de mascotas del sistema (GET /mascotas) es solo del administrador', async () => {
    mockDb([TODO_VACIO])
    expect((await request(app).get('/api/mascotas').set(auth('veterinario', 7))).status).toBe(403)
  })

  test('los datos del dueño no están al alcance de un cliente: el catálogo le responde 403', async () => {
    mockDb([CATALOGO])
    const res = await request(app).get('/api/mascotas/catalogo').set(auth('cliente', 9))
    expect(res.status).toBe(403)
  })
})

describe('RF-008 · Veterinario · actualiza datos y no elimina', () => {
  test('actualiza los datos de una mascota (peso, raza...)', async () => {
    mockDb([[/UPDATE mascota SET Fecha_nacimiento/, { affectedRows: 1 }]])
    const res = await request(app).put('/api/mascotas/3').set(auth('veterinario', 7)).send(DATOS)
    expect(res.status).toBe(200)
    expect(consultasQue(/UPDATE mascota SET Fecha_nacimiento/)[0][1]).toContain(13)
  })

  test('al actualizar se aplican las mismas validaciones del registro (400 y sin escribir)', async () => {
    mockDb([[/UPDATE mascota/, { affectedRows: 1 }]])
    const res = await request(app).put('/api/mascotas/3').set(auth('veterinario', 7)).send({ ...DATOS, Peso: -2 })
    expect(res.status).toBe(400)
    expect(huboEscrituras()).toBe(false)
  })

  brecha('eliminar una mascota es solo del administrador: el veterinario recibe 403 y no se modifica nada (hoy DELETE /mascotas/:id lo permite)', async () => {
    mockDb([[/UPDATE mascota SET Estado/, { affectedRows: 1 }]])
    const res = await request(app).delete('/api/mascotas/3').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })
})
