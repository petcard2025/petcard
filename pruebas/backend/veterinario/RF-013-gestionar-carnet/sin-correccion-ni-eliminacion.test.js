// RF-013 · Gestionar carnet de vacunas — rol VETERINARIO
// Registra y consulta vacunas (RF-012). La corrección y la eliminación de registros existentes corresponden
// al administrador: para otros roles la respuesta debe ser 403 y no se modifica nada.
jest.mock('@backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('@backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('@backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))

const request = require('supertest')
const app = require('@pruebas/helpers/app')
const { auth, mockDb, consultasQue, huboEscrituras, brecha, TODO_VACIO } = require('@pruebas/helpers/pruebas')

const VACUNA = {
  ID_mascota: 3, ID_servicio: 2, Nombre_vacuna: 'Rabia', Laboratorio: 'Zoetis', Lote: 'L-123',
  Fecha_aplicacion: '2026-11-01', Proxima_dosis: '2027-11-01', Estado: 'Aplicada', Observaciones: 'Sin reacciones'
}
const INSERTAR_OK = [/INSERT INTO carnetvacunas/, { insertId: 60 }]
const DUENO = [/SELECT c\.ID_usuario, m\.Nombre AS Nombre_mascota/, [{ ID_usuario: 1, Nombre_mascota: 'Firulais' }]]
const seInserto = () => consultasQue(/INSERT INTO carnetvacunas/).length > 0

describe('RF-013 · Veterinario · lo que sí puede hacer', () => {
  test('registrar una vacuna nueva', async () => {
    mockDb([INSERTAR_OK, DUENO])
    const res = await request(app).post('/api/vacunas').set(auth('veterinario', 7)).send(VACUNA)
    expect(res.status).toBe(200)
  })

  test('consultar el historial de vacunación de una mascota', async () => {
    mockDb([[/SELECT \* FROM carnetvacunas WHERE ID_mascota/, [{ ID_carnetVacunas: 60 }]]])
    const res = await request(app).get('/api/vacunas/mascota/3').set(auth('veterinario', 7))
    expect(res.status).toBe(200)
  })
})

describe('RF-013 · Veterinario · NO corrige ni elimina registros existentes', () => {
  beforeEach(() => mockDb([[/UPDATE carnetvacunas/, { affectedRows: 1 }], [/DELETE FROM carnetvacunas/, { affectedRows: 1 }], TODO_VACIO]))

  brecha('PUT /vacunas/:id responde 403 y no modifica (hoy cualquier usuario con sesión puede corregir)', async () => {
    const res = await request(app).put('/api/vacunas/60').set(auth('veterinario', 7)).send(VACUNA)
    expect(res.status).toBe(403)
    expect(huboEscrituras()).toBe(false)
  })

  brecha('DELETE /vacunas/:id responde 403 y no elimina (hoy cualquier usuario con sesión puede borrar)', async () => {
    const res = await request(app).delete('/api/vacunas/60').set(auth('veterinario', 7))
    expect(res.status).toBe(403)
    expect(consultasQue(/DELETE FROM carnetvacunas/)).toHaveLength(0)
  })

  test('sin token ni siquiera se puede intentar (401)', async () => {
    expect((await request(app).put('/api/vacunas/60').send(VACUNA)).status).toBe(401)
    expect((await request(app).delete('/api/vacunas/60')).status).toBe(401)
    expect(huboEscrituras()).toBe(false)
  })
})
