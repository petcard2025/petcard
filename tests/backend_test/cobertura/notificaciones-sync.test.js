// Cobertura · Sincronizador de notificaciones (cita / vacuna / plan de alimentación).
const crearSincronizador = require('../../../backend/src/services/notification-sync')

// BD simulada: cada regla es [patrón del SQL, filas | error]
function crear(reglas = []) {
  const db = {
    query: jest.fn((sql, params, cb) => {
      const regla = reglas.find(([patron]) => patron.test(sql))
      const r = regla ? regla[1] : []
      r instanceof Error ? cb(r) : cb(null, r)
    })
  }
  return { db, sync: crearSincronizador(db) }
}
const llamadas = (db, patron) => db.query.mock.calls.filter(c => patron.test(c[0]))

describe('upsert', () => {
  const N = { origen_tipo: 'cita', origen_id: 1, ID_usuario: 5, mensaje: 'hola', tipo: 'cita' }

  test('se omite si no hay usuario', async () => {
    const { db, sync } = crear()
    expect(await sync.upsert({ ...N, ID_usuario: null })).toEqual({ omitida: true })
    expect(db.query).not.toHaveBeenCalled()
  })

  test('crea la notificación si no existe (no leída por defecto)', async () => {
    const { db, sync } = crear([[/SELECT ID_notificacion/, []]])
    expect(await sync.upsert(N)).toEqual({ creada: true })
    const [, params] = llamadas(db, /INSERT/)[0]
    expect(params[5]).toBe(0)
    expect(params[6]).toBeNull()
  })

  test('crea la notificación ya leída con fecha de lectura', async () => {
    const { db, sync } = crear([[/SELECT ID_notificacion/, []]])
    await sync.upsert({ ...N, leida: 1 })
    const [, params] = llamadas(db, /INSERT/)[0]
    expect(params[5]).toBe(1)
    expect(params[6]).toBeInstanceOf(Date)
  })

  test('si el mensaje cambió, la actualiza y la marca como no leída', async () => {
    const { db, sync } = crear([[/SELECT ID_notificacion/, [{ ID_notificacion: 9, Mensaje: 'viejo', ID_usuario: 5 }]]])
    expect(await sync.upsert(N)).toEqual({ actualizada: true })
    expect(llamadas(db, /UPDATE notificacion/)[0][1]).toEqual(['hola', 5, 'cita', 9])
  })

  test('si cambió el usuario, también la actualiza', async () => {
    const { sync } = crear([[/SELECT ID_notificacion/, [{ ID_notificacion: 9, Mensaje: 'hola', ID_usuario: 6 }]]])
    expect(await sync.upsert(N)).toEqual({ actualizada: true })
  })

  test('si nada cambió, no toca la BD', async () => {
    const { db, sync } = crear([[/SELECT ID_notificacion/, [{ ID_notificacion: 9, Mensaje: 'hola', ID_usuario: 5 }]]])
    expect(await sync.upsert(N)).toEqual({ sinCambios: true })
    expect(llamadas(db, /UPDATE|INSERT/)).toHaveLength(0)
  })

  test('propaga el error de la BD', async () => {
    const { sync } = crear([[/SELECT ID_notificacion/, new Error('BD caída')]])
    await expect(sync.upsert(N)).rejects.toThrow('BD caída')
  })
})

describe('quitar y limpiarHuerfanas', () => {
  test('quitar borra la notificación enlazada', async () => {
    const { db, sync } = crear()
    await sync.quitar('cita', 3)
    expect(llamadas(db, /DELETE/)[0][1]).toEqual(['cita', 3])
  })

  test('limpiarHuerfanas sin usuario limpia citas, vacunas y planes de todos', async () => {
    const { db, sync } = crear()
    await sync.limpiarHuerfanas()
    const borrados = llamadas(db, /DELETE/)
    expect(borrados).toHaveLength(3)
    borrados.forEach(([sql, params]) => { expect(sql).not.toMatch(/ID_usuario = \?/); expect(params).toEqual([]) })
  })

  test('limpiarHuerfanas con usuario filtra por ese usuario', async () => {
    const { db, sync } = crear()
    await sync.limpiarHuerfanas(5)
    llamadas(db, /DELETE/).forEach(([sql, params]) => { expect(sql).toMatch(/ID_usuario = \?/); expect(params).toEqual([5]) })
  })
})

describe('sincronizarCita', () => {
  const FILA = { Fecha: '2026-12-01T00:00:00', Hora: '09:00:00', Estado: 'Pendiente', ID_usuario: 5, Nombre_mascota: 'Rex', Nombre_servicio: 'Baño' }
  const mensajeDe = async (fila) => {
    const { db, sync } = crear([[/FROM cita ci/, [fila]], [/SELECT ID_notificacion/, []]])
    await sync.sincronizarCita(1)
    return llamadas(db, /INSERT/)[0][1][2]
  }

  test('no hace nada si la cita no existe', async () => {
    const { sync } = crear([[/FROM cita ci/, []]])
    expect(await sync.sincronizarCita(1)).toEqual({ omitida: true })
  })

  test.each([
    ['Pendiente', '✅ Cita agendada'],
    ['Cancelada', '❌ Cita cancelada'],
    ['Completada', '☑️ Cita completada'],
    ['completa', '☑️ Cita completada'],
    ['Confirmada', '✅ Cita confirmada']
  ])('estado %s → "%s"', async (Estado, inicio) => {
    const msg = await mensajeDe({ ...FILA, Estado })
    expect(msg).toBe(`${inicio} para Rex — Baño el 2026-12-01 a las 09:00.`)
  })

  test('sin estado se toma como pendiente y usa textos por defecto', async () => {
    const msg = await mensajeDe({ ...FILA, Estado: null, Nombre_mascota: null, Nombre_servicio: null, Fecha: null, Hora: null })
    expect(msg).toBe('✅ Cita agendada para tu mascota — Consulta el  a las .')
  })

  test('pasa opciones (por ejemplo leida) al upsert', async () => {
    const { db, sync } = crear([[/FROM cita ci/, [FILA]], [/SELECT ID_notificacion/, []]])
    await sync.sincronizarCita(1, { leida: 1 })
    expect(llamadas(db, /INSERT/)[0][1][5]).toBe(1)
  })
})

describe('sincronizarVacuna', () => {
  const FILA = { Nombre_vacuna: 'Rabia', Fecha_aplicacion: '2026-12-01T00:00', Proxima_dosis: '2027-12-01', ID_usuario: 5, Nombre_mascota: 'Rex' }
  const mensajeDe = async (fila) => {
    const { db, sync } = crear([[/FROM carnetvacunas cv/, [fila]], [/SELECT ID_notificacion/, []]])
    await sync.sincronizarVacuna(1)
    return llamadas(db, /INSERT/)[0][1][2]
  }

  test('no hace nada si la vacuna no existe', async () => {
    const { sync } = crear([[/FROM carnetvacunas cv/, []]])
    expect(await sync.sincronizarVacuna(1)).toEqual({ omitida: true })
  })

  test('mensaje completo', async () => {
    expect(await mensajeDe(FILA)).toBe('💉 Vacuna "Rabia" registrada para Rex aplicada el 2026-12-01. Próxima dosis: 2027-12-01.')
  })

  test('sin fecha de aplicación, próxima dosis ni mascota', async () => {
    const msg = await mensajeDe({ ...FILA, Fecha_aplicacion: null, Proxima_dosis: null, Nombre_mascota: null })
    expect(msg).toBe('💉 Vacuna "Rabia" registrada para tu mascota.')
  })
})

describe('sincronizarPlan', () => {
  const FILA = { Tipo_dieta: 'Barf', Fecha_inicio: '2026-12-01', Fecha_fin: '2027-01-01', ID_usuario: 5, Nombre_mascota: 'Rex' }
  const mensajeDe = async (fila) => {
    const { db, sync } = crear([[/FROM planalimentacion pa/, [fila]], [/SELECT ID_notificacion/, []]])
    await sync.sincronizarPlan(1)
    return llamadas(db, /INSERT/)[0][1][2]
  }

  test('no hace nada si el plan no existe', async () => {
    const { sync } = crear([[/FROM planalimentacion pa/, []]])
    expect(await sync.sincronizarPlan(1)).toEqual({ omitida: true })
  })

  test('mensaje completo', async () => {
    expect(await mensajeDe(FILA)).toBe('🍖 Plan de alimentación (Barf) registrado para Rex desde el 2026-12-01 hasta el 2027-01-01.')
  })

  test('sin dieta, fechas ni mascota', async () => {
    const msg = await mensajeDe({ ...FILA, Tipo_dieta: null, Fecha_inicio: null, Fecha_fin: null, Nombre_mascota: null })
    expect(msg).toBe('🍖 Plan de alimentación registrado para tu mascota.')
  })
})
