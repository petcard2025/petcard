// Cobertura · Servicios internos: SMS (Twilio), notificaciones automáticas y Google Calendar.
const SRC = '../../../backend/src'

describe('sms.service', () => {
  let enviarSMS, normalizarTelefono, create

  beforeEach(() => {
    jest.resetModules()
    create = jest.fn()
    jest.doMock('twilio', () => jest.fn(() => ({ messages: { create } })))
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    ;({ enviarSMS, normalizarTelefono } = require(`${SRC}/services/sms.service`))
  })
  afterEach(() => jest.restoreAllMocks())

  test.each([
    ['+573001234567', '+573001234567'],       // ya viene con +57 y 10 dígitos
    ['+57300123', '+57300123'],               // +57 con otra longitud: se respeta
    ['573001234567', '+573001234567'],        // 57 + 10 dígitos
    ['3001234567', '+573001234567'],          // 10 dígitos
    ['03001234567', '+573001234567'],         // 0 + 10 dígitos
    ['+14155550123', '+14155550123'],         // número de otro país
    ['12345', '+5712345'],                    // cualquier otro caso
    ['300 123-4567', '+573001234567'],        // limpia espacios y guiones
    [3001234567, '+573001234567']             // acepta números
  ])('normalizarTelefono(%p) → %s', (entrada, esperado) => {
    expect(normalizarTelefono(entrada)).toBe(esperado)
  })

  test('enviarSMS manda el mensaje con Twilio y devuelve el sid', async () => {
    create.mockResolvedValue({ sid: 'SM123' })
    const r = await enviarSMS('3001234567', 'Hola')
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ body: 'Hola', to: '+573001234567' }))
    expect(r).toEqual({ success: true, sid: 'SM123', to: '+573001234567' })
  })

  test('enviarSMS devuelve success:false si Twilio falla', async () => {
    create.mockRejectedValue(new Error('número inválido'))
    expect(await enviarSMS('3001234567', 'Hola')).toEqual({ success: false, error: 'número inválido' })
  })
})

describe('notification.service', () => {
  let db, enviarSMS, crearNotificacionAutomatica

  beforeEach(() => {
    jest.resetModules()
    db = { query: jest.fn() }
    enviarSMS = jest.fn().mockResolvedValue({ success: true })
    jest.doMock(`${SRC}/config/database`, () => db)
    jest.doMock(`${SRC}/services/sms.service`, () => ({ enviarSMS }))
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    ;({ crearNotificacionAutomatica } = require(`${SRC}/services/notification.service`))
  })
  afterEach(() => jest.restoreAllMocks())

  test('si falla el INSERT devuelve success:false', async () => {
    db.query.mockImplementation((sql, p, cb) => cb(new Error('x')))
    expect(await crearNotificacionAutomatica(1, 'm', 'cita')).toEqual({ success: false })
  })

  test('canal Sistema: guarda y no envía SMS', async () => {
    db.query.mockImplementation((sql, p, cb) => cb(null, { insertId: 8 }))
    expect(await crearNotificacionAutomatica(1, 'm', 'cita')).toEqual({ success: true, ID_notificacion: 8 })
    expect(enviarSMS).not.toHaveBeenCalled()
  })

  test('canal SMS: envía el mensaje al teléfono del usuario', async () => {
    db.query.mockImplementation((sql, p, cb) => (/INSERT/.test(sql) ? cb(null, { insertId: 8 }) : cb(null, [{ Telefono: '300' }])))
    const r = await crearNotificacionAutomatica(1, 'm', 'cita', 'SMS')
    expect(enviarSMS).toHaveBeenCalledWith('300', 'm')
    expect(r.success).toBe(true)
  })

  test.each([
    ['el usuario no tiene teléfono', (cb) => cb(null, [{ Telefono: null }])],
    ['el usuario no existe', (cb) => cb(null, [])],
    ['falla la consulta del teléfono', (cb) => cb(new Error('x'))]
  ])('canal SMS: no envía si %s, pero la notificación queda guardada', async (_n, respuesta) => {
    db.query.mockImplementation((sql, p, cb) => (/INSERT/.test(sql) ? cb(null, { insertId: 8 }) : respuesta(cb)))
    expect(await crearNotificacionAutomatica(1, 'm', 'cita', 'SMS')).toEqual({ success: true, ID_notificacion: 8 })
    expect(enviarSMS).not.toHaveBeenCalled()
  })
})

describe('google-calendar.service', () => {
  let insert, GoogleAuth, getClient, crearEventoCalendar, getCalendarClient

  beforeEach(() => {
    jest.resetModules()
    insert = jest.fn().mockResolvedValue({ data: { id: 'evento-1' } })
    getClient = jest.fn().mockResolvedValue('cliente-auth')
    GoogleAuth = jest.fn(() => ({ getClient }))
    jest.doMock('googleapis', () => ({
      google: { auth: { GoogleAuth }, calendar: jest.fn(() => ({ events: { insert } })) }
    }))
    process.env.GOOGLE_CALENDAR_ID = 'cal-1'
    process.env.GOOGLE_CREDENTIALS_PATH = './cred.json'
    ;({ crearEventoCalendar, getCalendarClient } = require(`${SRC}/services/google-calendar.service`))
  })

  test('getCalendarClient autentica con el archivo de credenciales', async () => {
    await getCalendarClient()
    expect(GoogleAuth).toHaveBeenCalledWith(expect.objectContaining({ keyFile: './cred.json' }))
  })

  test('crea el evento con la hora de Colombia y devuelve su id', async () => {
    const id = await crearEventoCalendar({
      Fecha: '2026-12-01T00:00:00.000Z', Hora: '02:00 PM',
      Nombre_mascota: 'Rex', Motivo: 'Control', Nombre_servicio: 'Consulta', Observaciones: 'ninguna'
    })
    expect(id).toBe('evento-1')
    const { calendarId, resource } = insert.mock.calls[0][0]
    expect(calendarId).toBe('cal-1')
    expect(resource.summary).toBe('Cita PetCard — Rex')
    expect(resource.start).toEqual({ dateTime: '2026-12-01T14:00:00', timeZone: 'America/Bogota' })
    expect(resource.end.dateTime).toBe('2026-12-01T15:00:00')
    expect(resource.description).toContain('Motivo: Control')
  })

  test('usa textos por defecto si faltan datos opcionales', async () => {
    await crearEventoCalendar({ Fecha: '2026-12-01', Hora: '08:30' })
    const { resource } = insert.mock.calls[0][0]
    expect(resource.summary).toBe('Cita PetCard — Mascota')
    expect(resource.description).toBe('Motivo: \nServicio: \nObservaciones: ')
    expect(resource.end.dateTime).toBe('2026-12-01T09:30:00')
  })

  test('una cita a las 11 p. m. termina a las 23:59', async () => {
    await crearEventoCalendar({ Fecha: '2026-12-01', Hora: '11:00 PM' })
    expect(insert.mock.calls[0][0].resource.end.dateTime).toBe('2026-12-01T23:59:00')
  })

  test.each([
    ['fecha inválida', { Fecha: 'mañana', Hora: '08:00' }],
    ['hora inválida', { Fecha: '2026-12-01', Hora: 'abc' }]
  ])('lanza error con %s', async (_n, cita) => {
    await expect(crearEventoCalendar(cita)).rejects.toThrow('Fecha/Hora invalida')
    expect(insert).not.toHaveBeenCalled()
  })
})
