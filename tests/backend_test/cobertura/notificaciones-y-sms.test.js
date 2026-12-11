// Cobertura · Controlador de notificaciones y de SMS (rutas /api/notificaciones y /api/sms).
jest.mock('../../../backend/src/config/database', () => ({ query: jest.fn() }))
jest.mock('../../../backend/src/services/sms.service', () => ({ enviarSMS: jest.fn() }))
jest.mock('../../../backend/mailer', () => ({ enviarCorreoRecuperacion: jest.fn() }))

const request = require('supertest')
const app = require('../helpers/app')
const { enviarSMS } = require('../../../backend/src/services/sms.service')
const { auth, mockDb, consultasQue, falla } = require('../helpers/pruebas')

const USER = auth('cliente', 7)
const ADMIN = auth('administrador')

describe('Notificaciones · consulta', () => {
  test.each([
    ['GET /api/notificaciones', '/api/notificaciones', /FROM notificacion n/],
    ['GET /usuario/:id', '/api/notificaciones/usuario/7', /FROM notificacion WHERE ID_usuario = \? ORDER/],
    ['GET /usuario/:id/no-leidas', '/api/notificaciones/usuario/7/no-leidas', /Leida = 0/]
  ])('%s devuelve la lista y responde 500 si falla la BD', async (_n, url, patron) => {
    mockDb([[patron, [{ ID_notificacion: 1 }]]])
    const ok = await request(app).get(url).set(USER)
    expect(ok.status).toBe(200)
    expect(ok.body).toEqual([{ ID_notificacion: 1 }])

    mockDb([[patron, falla('x')]])
    expect((await request(app).get(url).set(USER)).status).toBe(500)
  })

  test('GET /:id devuelve la notificación', async () => {
    mockDb([[/WHERE ID_notificacion = \?/, [{ ID_notificacion: 3 }]]])
    const res = await request(app).get('/api/notificaciones/3').set(USER)
    expect(res.body).toEqual({ ID_notificacion: 3 })
  })

  test('GET /:id responde 404 si no existe y 500 si falla la BD', async () => {
    mockDb([[/WHERE ID_notificacion = \?/, []]])
    expect((await request(app).get('/api/notificaciones/3').set(USER)).status).toBe(404)
    mockDb([[/WHERE ID_notificacion = \?/, falla('x')]])
    expect((await request(app).get('/api/notificaciones/3').set(USER)).status).toBe(500)
  })
})

describe('Notificaciones · crear', () => {
  const BASE = { ID_usuario: 7, ID_sistemaCorreo: 1, Mensaje: 'Hola', Tipo: 'cita' }

  test('canal Sistema: guarda y no envía SMS', async () => {
    mockDb([[/INSERT INTO notificacion/, { insertId: 11 }]])
    const res = await request(app).post('/api/notificaciones').set(ADMIN).send({ ...BASE, Canal: 'Sistema' })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ID_notificacion: 11, sms_enviado: false })
    expect(enviarSMS).not.toHaveBeenCalled()
  })

  test('responde 500 si falla el INSERT', async () => {
    mockDb([[/INSERT INTO notificacion/, falla('x')]])
    expect((await request(app).post('/api/notificaciones').set(ADMIN).send(BASE)).status).toBe(500)
  })

  test('canal SMS: envía el mensaje al teléfono del usuario', async () => {
    mockDb([[/INSERT INTO notificacion/, { insertId: 11 }], [/SELECT Telefono, Nombre/, [{ Telefono: '3001234567' }]]])
    enviarSMS.mockResolvedValue({ success: true })
    const res = await request(app).post('/api/notificaciones').set(ADMIN).send({ ...BASE, Canal: 'SMS' })
    expect(enviarSMS).toHaveBeenCalledWith('3001234567', 'Hola')
    expect(res.body.sms_enviado).toBe(true)
  })

  test('canal SMS: informa el error si Twilio falla', async () => {
    mockDb([[/INSERT INTO notificacion/, { insertId: 11 }], [/SELECT Telefono, Nombre/, [{ Telefono: '3001234567' }]]])
    enviarSMS.mockResolvedValue({ success: false, error: 'sin saldo' })
    const res = await request(app).post('/api/notificaciones').set(ADMIN).send({ ...BASE, Canal: 'SMS' })
    expect(res.body).toMatchObject({ sms_enviado: false, sms_error: 'sin saldo' })
  })

  test.each([
    ['el usuario no tiene teléfono', [{ Telefono: null }]],
    ['el usuario no existe', []]
  ])('canal SMS: no envía si %s', async (_n, usuarios) => {
    mockDb([[/INSERT INTO notificacion/, { insertId: 11 }], [/SELECT Telefono, Nombre/, usuarios]])
    const res = await request(app).post('/api/notificaciones').set(ADMIN).send({ ...BASE, Canal: 'SMS' })
    expect(res.status).toBe(200)
    expect(res.body.sms_enviado).toBe(false)
    expect(enviarSMS).not.toHaveBeenCalled()
  })

  test('canal SMS: no envía si falla la consulta del teléfono', async () => {
    mockDb([[/INSERT INTO notificacion/, { insertId: 11 }], [/SELECT Telefono, Nombre/, falla('x')]])
    const res = await request(app).post('/api/notificaciones').set(ADMIN).send({ ...BASE, Canal: 'SMS' })
    expect(res.status).toBe(200)
    expect(enviarSMS).not.toHaveBeenCalled()
  })

  test('canal SMS sin ID_usuario: solo guarda', async () => {
    mockDb([[/INSERT INTO notificacion/, { insertId: 11 }]])
    const res = await request(app).post('/api/notificaciones').set(ADMIN).send({ Mensaje: 'x', Canal: 'SMS' })
    expect(res.status).toBe(200)
    expect(enviarSMS).not.toHaveBeenCalled()
  })
})

describe('Notificaciones · editar, borrar y marcar', () => {
  test('PUT /:id actualiza', async () => {
    mockDb([[/UPDATE notificacion SET Mensaje/, {}]])
    const res = await request(app).put('/api/notificaciones/4').set(USER).send({ Mensaje: 'm', Tipo: 't', Canal: 'Sistema' })
    expect(res.body).toEqual({ message: 'Notificacion actualizada', ID_notificacion: '4' })
    mockDb([[/UPDATE notificacion/, falla('x')]])
    expect((await request(app).put('/api/notificaciones/4').set(USER).send({})).status).toBe(500)
  })

  test('DELETE /:id elimina', async () => {
    mockDb([[/DELETE FROM notificacion WHERE ID_notificacion=\?/, {}]])
    const res = await request(app).delete('/api/notificaciones/4').set(USER)
    expect(res.body).toEqual({ message: 'Notificacion eliminada' })
    mockDb([[/DELETE FROM notificacion/, falla('x')]])
    expect((await request(app).delete('/api/notificaciones/4').set(USER)).status).toBe(500)
  })

  test('PATCH /:id/marcar-como-leida', async () => {
    mockDb([[/SET Leida = 1/, {}]])
    const res = await request(app).patch('/api/notificaciones/4/marcar-como-leida').set(USER)
    expect(res.body).toEqual({ message: 'Notificacion marcada como leida', ID_notificacion: '4' })
    mockDb([[/SET Leida = 1/, falla('x')]])
    expect((await request(app).patch('/api/notificaciones/4/marcar-como-leida').set(USER)).status).toBe(500)
  })

  test('PATCH /marcar-como-leidas/bulk marca varias', async () => {
    mockDb([[/IN \(\?,\?\)/, {}]])
    const res = await request(app).patch('/api/notificaciones/marcar-como-leidas/bulk').set(USER).send({ ids: [1, 2] })
    expect(res.body).toEqual({ actualizadas: 2 })
    expect(consultasQue(/IN \(\?,\?\)/)[0][1]).toEqual([1, 2])
  })

  test.each([[{}], [{ ids: [] }], [{ ids: 'x' }]])('PATCH bulk responde 400 con %j', async (body) => {
    const res = await request(app).patch('/api/notificaciones/marcar-como-leidas/bulk').set(USER).send(body)
    expect(res.status).toBe(400)
  })

  test('PATCH bulk responde 500 si falla la BD', async () => {
    mockDb([[/SET Leida = 1/, falla('x')]])
    expect((await request(app).patch('/api/notificaciones/marcar-como-leidas/bulk').set(USER).send({ ids: [1] })).status).toBe(500)
  })

  test('DELETE /bulk elimina varias y no se confunde con DELETE /:id', async () => {
    mockDb([[/DELETE FROM notificacion WHERE ID_notificacion IN/, {}]])
    const res = await request(app).delete('/api/notificaciones/bulk').set(USER).send({ ids: [1, 2, 3] })
    expect(res.body).toEqual({ eliminadas: 3 })
    expect(consultasQue(/IN \(\?,\?,\?\)/)).toHaveLength(1)
  })

  test.each([[{}], [{ ids: [] }]])('DELETE /bulk responde 400 con %j', async (body) => {
    expect((await request(app).delete('/api/notificaciones/bulk').set(USER).send(body)).status).toBe(400)
  })

  test('DELETE /bulk responde 500 si falla la BD', async () => {
    mockDb([[/DELETE FROM notificacion/, falla('x')]])
    expect((await request(app).delete('/api/notificaciones/bulk').set(USER).send({ ids: [1] })).status).toBe(500)
  })

  test('DELETE /usuario/:id/todas borra todas las del usuario', async () => {
    mockDb([[/WHERE ID_usuario = \?/, { affectedRows: 5 }]])
    const res = await request(app).delete('/api/notificaciones/usuario/7/todas').set(USER)
    expect(res.body).toEqual({ eliminadas: 5 })
    mockDb([[/DELETE FROM notificacion/, falla('x')]])
    expect((await request(app).delete('/api/notificaciones/usuario/7/todas').set(USER)).status).toBe(500)
  })
})

describe('Notificaciones · estadísticas', () => {
  test('GET /estadisticas (no se confunde con GET /:id)', async () => {
    mockDb([[/COUNT\(\*\) as total/, [{ total: 3, leidas: 1, no_leidas: 2 }]]])
    const res = await request(app).get('/api/notificaciones/estadisticas').set(USER)
    expect(res.body).toEqual({ total: 3, leidas: 1, no_leidas: 2 })
    expect(consultasQue(/WHERE ID_notificacion = \?/)).toHaveLength(0)
    mockDb([[/COUNT/, falla('x')]])
    expect((await request(app).get('/api/notificaciones/estadisticas').set(USER)).status).toBe(500)
  })

  test('GET /usuario/:id/estadisticas', async () => {
    mockDb([[/COUNT\(\*\) as total/, [{ total: 1 }]]])
    const res = await request(app).get('/api/notificaciones/usuario/7/estadisticas').set(USER)
    expect(res.body).toEqual({ total: 1 })
    mockDb([[/COUNT/, falla('x')]])
    expect((await request(app).get('/api/notificaciones/usuario/7/estadisticas').set(USER)).status).toBe(500)
  })
})

describe('SMS · /api/sms (solo administrador)', () => {
  test('POST /enviar exige teléfono y mensaje', async () => {
    const res = await request(app).post('/api/sms/enviar').set(ADMIN).send({ telefono: '300' })
    expect(res.status).toBe(400)
  })

  test('POST /enviar envía el SMS', async () => {
    enviarSMS.mockResolvedValue({ success: true, sid: 'SM1' })
    const res = await request(app).post('/api/sms/enviar').set(ADMIN).send({ telefono: '300', mensaje: 'hola' })
    expect(res.body).toEqual({ message: 'SMS enviado exitosamente', sid: 'SM1' })
  })

  test('POST /enviar responde 500 si Twilio falla', async () => {
    enviarSMS.mockResolvedValue({ success: false, error: 'boom' })
    const res = await request(app).post('/api/sms/enviar').set(ADMIN).send({ telefono: '300', mensaje: 'hola' })
    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Error enviando SMS: boom')
  })

  describe('POST /confirmar-cita', () => {
    const CITA = { Fecha: '2026-12-01', Hora: '09:00', Nombre_mascota: 'Rex', Nombre_cliente: 'Ana', Telefono: '3001234567', Nombre_servicio: 'Baño', Nombre_veterinario: 'Luis' }
    const url = '/api/sms/confirmar-cita'

    test('400 sin ID_cita', async () => {
      expect((await request(app).post(url).set(ADMIN).send({})).status).toBe(400)
    })
    test('500 si falla la BD', async () => {
      mockDb([[/FROM cita ci/, falla('x')]])
      expect((await request(app).post(url).set(ADMIN).send({ ID_cita: 1 })).status).toBe(500)
    })
    test('404 si la cita no existe', async () => {
      mockDb([[/FROM cita ci/, []]])
      expect((await request(app).post(url).set(ADMIN).send({ ID_cita: 1 })).status).toBe(404)
    })
    test('400 si el cliente no tiene teléfono', async () => {
      mockDb([[/FROM cita ci/, [{ ...CITA, Telefono: null }]]])
      expect((await request(app).post(url).set(ADMIN).send({ ID_cita: 1 })).status).toBe(400)
    })
    test('envía el SMS de confirmación', async () => {
      mockDb([[/FROM cita ci/, [CITA]]])
      enviarSMS.mockResolvedValue({ success: true, sid: 'SM2' })
      const res = await request(app).post(url).set(ADMIN).send({ ID_cita: 1 })
      expect(res.body).toEqual({ message: 'SMS de confirmacion enviado', sid: 'SM2' })
      const [tel, msg] = enviarSMS.mock.calls[0]
      expect(tel).toBe('3001234567')
      expect(msg).toContain('Rex')
      expect(msg).toContain('Luis')
    })
    test('500 si Twilio falla', async () => {
      mockDb([[/FROM cita ci/, [CITA]]])
      enviarSMS.mockResolvedValue({ success: false, error: 'boom' })
      expect((await request(app).post(url).set(ADMIN).send({ ID_cita: 1 })).status).toBe(500)
    })
  })

  describe('POST /recordatorio-vacuna', () => {
    const VAC = { Nombre_vacuna: 'Rabia', Proxima_dosis: '2027-01-10', Nombre_mascota: 'Rex', Nombre_cliente: 'Ana', Telefono: '3001234567' }
    const url = '/api/sms/recordatorio-vacuna'

    test('400 sin ID_carnetVacunas', async () => {
      expect((await request(app).post(url).set(ADMIN).send({})).status).toBe(400)
    })
    test('500 si falla la BD', async () => {
      mockDb([[/FROM carnetvacunas cv/, falla('x')]])
      expect((await request(app).post(url).set(ADMIN).send({ ID_carnetVacunas: 1 })).status).toBe(500)
    })
    test('404 si la vacuna no existe', async () => {
      mockDb([[/FROM carnetvacunas cv/, []]])
      expect((await request(app).post(url).set(ADMIN).send({ ID_carnetVacunas: 1 })).status).toBe(404)
    })
    test('400 si el cliente no tiene teléfono', async () => {
      mockDb([[/FROM carnetvacunas cv/, [{ ...VAC, Telefono: '' }]]])
      expect((await request(app).post(url).set(ADMIN).send({ ID_carnetVacunas: 1 })).status).toBe(400)
    })
    test('envía el recordatorio', async () => {
      mockDb([[/FROM carnetvacunas cv/, [VAC]]])
      enviarSMS.mockResolvedValue({ success: true, sid: 'SM3' })
      const res = await request(app).post(url).set(ADMIN).send({ ID_carnetVacunas: 1 })
      expect(res.body).toEqual({ message: 'Recordatorio SMS enviado', sid: 'SM3' })
      expect(enviarSMS.mock.calls[0][1]).toContain('Rabia')
    })
    test('500 si Twilio falla', async () => {
      mockDb([[/FROM carnetvacunas cv/, [VAC]]])
      enviarSMS.mockResolvedValue({ success: false, error: 'boom' })
      expect((await request(app).post(url).set(ADMIN).send({ ID_carnetVacunas: 1 })).status).toBe(500)
    })
  })
})
