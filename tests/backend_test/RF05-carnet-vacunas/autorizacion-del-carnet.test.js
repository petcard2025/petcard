// RF05 - Carnet digital de vacunas (pruebas de Diego)
// Autorización del carnet: solo el personal clínico (veterinario o administrador) puede gestionar
// los registros; el veterinario solo modifica las vacunas que él registró y el administrador, cualquiera.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { auth, mockDb, consultasQue } = require('../helpers/pruebas')

// El veterinario que inicia sesión (usuario 1) tiene el perfil de veterinario 7
const PERFIL_VET = [/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 7 }]]
const UPDATE_OK = [/UPDATE carnetvacunas SET/, { affectedRows: 1 }]
const CAMBIOS = { Nombre_vacuna: 'Rabia', Lote: 'R-2026', Estado: 'Aplicada', Fecha_aplicacion: '2026-12-01' }
const editar = (Rol) => request(app).put('/api/vacunas/13').set(auth(Rol)).send(CAMBIOS)

describe('RF05 · Autorización del carnet', () => {
  describe('solo el personal clínico gestiona el carnet', () => {
    test.each(['cliente', 'sin-rol'])('rechaza modificaciones del rol "%s" (403, sin tocar la BD)', async (Rol) => {
      mockDb([UPDATE_OK])
      const res = await editar(Rol)
      expect(res.status).toBe(403)
      expect(res.body.error).toMatch(/veterinario o administrador/)
      expect(consultasQue(/UPDATE carnetvacunas/)).toHaveLength(0)
    })

    test.each(['cliente', 'sin-rol'])('el rol "%s" tampoco puede registrar ni eliminar vacunas', async (Rol) => {
      mockDb([])
      expect((await request(app).post('/api/vacunas').set(auth(Rol)).send(CAMBIOS)).status).toBe(403)
      expect((await request(app).delete('/api/vacunas/13').set(auth(Rol))).status).toBe(403)
    })

    test.each(['veterinario', 'administrador'])('permite gestionar el carnet a "%s"', async (Rol) => {
      mockDb([PERFIL_VET, [/FROM veterinario_carnetvacunas WHERE/, [{ x: 1 }]], UPDATE_OK])
      expect((await editar(Rol)).status).toBe(200)
    })
  })

  describe('trazabilidad: quién registró la vacuna', () => {
    test('el veterinario solo modifica vacunas que registró', async () => {
      mockDb([PERFIL_VET, [/FROM veterinario_carnetvacunas WHERE/, []], UPDATE_OK])
      const res = await editar('veterinario')
      // se busca la vacuna 13 registrada por el veterinario 7
      expect(consultasQue(/FROM veterinario_carnetvacunas WHERE/)[0][1]).toEqual(['13', 7])
      expect(res.status).toBe(403)
      expect(res.body.error).toMatch(/registradas por ti/)
      expect(consultasQue(/UPDATE carnetvacunas/)).toHaveLength(0)
    })

    test('el administrador puede corregir cualquier vacuna (no se revisa quién la registró)', async () => {
      mockDb([UPDATE_OK])
      const res = await editar('administrador')
      expect(res.status).toBe(200)
      expect(consultasQue(/FROM veterinario_carnetvacunas/)).toHaveLength(0)
    })

    test('un veterinario sin perfil de veterinario no puede gestionar el carnet', async () => {
      mockDb([[/FROM veterinario WHERE ID_usuario/, []], UPDATE_OK])
      expect((await editar('veterinario')).status).toBe(403)
      expect(consultasQue(/UPDATE carnetvacunas/)).toHaveLength(0)
    })
  })
})
