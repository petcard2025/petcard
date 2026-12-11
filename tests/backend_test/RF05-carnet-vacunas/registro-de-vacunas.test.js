// RF05 - Carnet digital de vacunas
// Registrar una vacuna: POST /api/vacunas. Solo veterinario o administrador; queda asociado el profesional
// responsable (veterinario_carnetvacunas) y, si hay próxima dosis, se avisa automáticamente al dueño.
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))
jest.mock('../../../backend/src/services/notification.service', () => ({ crearNotificacionAutomatica: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { crearNotificacionAutomatica } = require('../../../backend/src/services/notification.service')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const VACUNA = {
  ID_mascota: 3, ID_servicio: 8, Nombre_vacuna: 'Rabia', Lote: 'L-2026-01',
  Fecha_aplicacion: '2026-03-10', Proxima_dosis: '2027-03-10', Estado: 'Aplicada', Observaciones: 'Sin reacción'
}
// El veterinario que inicia sesión (usuario 1) tiene el perfil de veterinario 5
const PERFIL_VET = [/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 5, Cargo: 'Veterinario', Especialidad: 'General' }]]
const INSERTAR_OK = [/INSERT INTO carnetvacunas/, { insertId: 21 }]
const ENLACE_OK = [/INSERT INTO veterinario_carnetvacunas/, { insertId: 4 }]
const DUENO = [/FROM mascota m JOIN cliente c ON c.ID_cliente = m.ID_cliente/, [{ ID_usuario: 2, Nombre_mascota: 'Rex' }]]
const REGISTRO_OK = [PERFIL_VET, INSERTAR_OK, ENLACE_OK, DUENO]
const registrar = (cuerpo = VACUNA, rol = 'veterinario') => request(app).post('/api/vacunas').set(auth(rol)).send(cuerpo)

describe('RF05 · Registro de vacunas (POST /api/vacunas)', () => {
  describe('registro exitoso', () => {
    test('401 sin token', async () => {
      expect((await request(app).post('/api/vacunas').send(VACUNA)).status).toBe(401)
    })

    test('registra la vacuna (201) y devuelve su id, los datos enviados y el veterinario responsable', async () => {
      mockDb(REGISTRO_OK)
      const res = await registrar()
      expect(res.status).toBe(201)
      expect(res.body).toMatchObject({ ID_carnetVacunas: 21, ID_mascota: 3, Nombre_vacuna: 'Rabia', Lote: 'L-2026-01', ID_veterinario: 5 })
    })

    test('guarda todos los datos del carnet en el orden correcto', async () => {
      mockDb(REGISTRO_OK)
      await registrar()
      expect(consultasQue(/INSERT INTO carnetvacunas/)[0][1]).toEqual([
        3, 8, 'Rabia', 'L-2026-01', '2026-03-10', '2027-03-10', 'Aplicada', 'Sin reacción'
      ])
    })

    test('el veterinario y el administrador pueden registrar vacunas (el admin indica el veterinario)', async () => {
      mockDb(REGISTRO_OK)
      expect((await registrar(VACUNA, 'veterinario')).status).toBe(201)
      expect((await registrar({ ...VACUNA, ID_veterinario: 5 }, 'administrador')).status).toBe(201)
    })
  })

  describe('notificación automática al dueño', () => {
    test('se avisa al dueño la próxima dosis (tipo "vacuna", canal "Sistema")', async () => {
      mockDb(REGISTRO_OK)
      await registrar()
      expect(crearNotificacionAutomatica).toHaveBeenCalledTimes(1)
      const [idUsuario, mensaje, tipo, canal] = crearNotificacionAutomatica.mock.calls[0]
      expect(idUsuario).toBe(2)
      expect(tipo).toBe('vacuna')
      expect(canal).toBe('Sistema')
      expect(mensaje).toBe('Vacuna "Rabia" aplicada para Rex. Próxima dosis: 2027-03-10.')
    })

    test('el dueño se busca a partir de la mascota de la vacuna', async () => {
      mockDb(REGISTRO_OK)
      await registrar()
      expect(consultasQue(/FROM mascota m JOIN cliente c/)[0][1]).toEqual([3])
    })

    test('sin próxima dosis no hay nada que avisar: no se notifica', async () => {
      mockDb(REGISTRO_OK)
      const res = await registrar({ ...VACUNA, Proxima_dosis: null })
      expect(res.status).toBe(201)
      expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
    })

    test('una vacuna sin fecha de aplicación queda "Programada" y el aviso lo dice', async () => {
      mockDb(REGISTRO_OK)
      await registrar({ ...VACUNA, Fecha_aplicacion: null, Estado: undefined })
      expect(crearNotificacionAutomatica.mock.calls[0][1]).toMatch(/programada para Rex/)
      expect(crearNotificacionAutomatica.mock.calls[0][1]).not.toMatch(/aplicada/)
    })

    test('si no se encuentra al dueño, la vacuna igual se registra y no se notifica', async () => {
      mockDb([PERFIL_VET, INSERTAR_OK, ENLACE_OK, [/FROM mascota m JOIN cliente c/, []]])
      const res = await registrar()
      expect(res.status).toBe(201)
      expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
    })

    test('si falla la búsqueda del dueño, la vacuna igual se registra', async () => {
      mockDb([PERFIL_VET, INSERTAR_OK, ENLACE_OK, [/FROM mascota m JOIN cliente c/, falla('fallo')]])
      const res = await registrar()
      expect(res.status).toBe(201)
      expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
    })
  })

  describe('validaciones y permisos', () => {
    test('400 si falta la mascota, el nombre de la vacuna o el lote (y no se guarda nada)', async () => {
      mockDb(REGISTRO_OK)
      for (const campo of ['ID_mascota', 'Nombre_vacuna', 'Lote']) {
        const res = await registrar({ ...VACUNA, [campo]: undefined })
        expect(res.status).toBe(400)
      }
      expect(consultasQue(/INSERT INTO carnetvacunas/)).toHaveLength(0)
    })

    test('un cliente NO puede registrar vacunas en el carnet (403)', async () => {
      mockDb(REGISTRO_OK)
      const res = await registrar(VACUNA, 'cliente')
      expect(res.status).toBe(403)
      expect(consultasQue(/INSERT INTO carnetvacunas/)).toHaveLength(0)
    })
  })

  describe('errores', () => {
    test('500 si falla el INSERT (y no se notifica)', async () => {
      mockDb([PERFIL_VET, [/INSERT INTO carnetvacunas/, falla('fallo')], ENLACE_OK, DUENO])
      const res = await registrar()
      expect(res.status).toBe(500)
      expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
    })

    test('si no se puede asociar el veterinario, se deshace la vacuna (500)', async () => {
      mockDb([PERFIL_VET, INSERTAR_OK, [/INSERT INTO veterinario_carnetvacunas/, falla('fallo')], [/DELETE FROM carnetvacunas/, { affectedRows: 1 }], DUENO])
      const res = await registrar()
      expect(res.status).toBe(500)
      expect(consultasQue(/DELETE FROM carnetvacunas/)[0][1]).toEqual([21])
      expect(crearNotificacionAutomatica).not.toHaveBeenCalled()
    })
  })

  test.todo('la próxima dosis debería ser posterior a la fecha de aplicación (hoy no se valida)')
})
