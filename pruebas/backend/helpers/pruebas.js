// Ayudas compartidas por las pruebas de los requerimientos (RF-001 a RF-019 del ERS).
// OJO: cada archivo de prueba debe hacer su propio jest.mock(...) de la base de datos
// (jest solo permite hacerlo dentro del archivo de prueba).
const jwt = require('jsonwebtoken')
const db = require('@backend/src/config/database')

// Cabecera Authorization para un usuario con cierto rol
const auth = (Rol, ID_usuario = 1) => ({
  Authorization: `Bearer ${jwt.sign({ ID_usuario, Rol }, process.env.JWT_SECRET)}`
})

// Simula la BD: cada regla es [patrón del SQL, respuesta | función(params, cb)]
function mockDb(reglas) {
  db.query.mockImplementation((sql, params, cb) => {
    if (typeof params === 'function') { cb = params; params = [] }
    if (!cb) return
    const regla = reglas.find(([patron]) => patron.test(sql))
    if (!regla) return cb(new Error('Consulta no simulada: ' + sql.slice(0, 60)))
    const r = regla[1]
    typeof r === 'function' ? r(params, cb) : cb(null, r)
  })
}

// Consultas SQL que se enviaron a la BD y coinciden con el patrón: [[sql, params], ...]
const consultasQue = (patron) => db.query.mock.calls.filter(c => patron.test(c[0]))
const falla = (msg) => (p, cb) => cb(new Error(msg))

// Congela SOLO la fecha (no los timers), para que las pruebas no dependan del día en que se corran.
// 2026-11-25 15:00 UTC = 10:00 a. m. en Colombia.
const FECHA_PRUEBA = '2026-11-25T15:00:00Z'
const congelarFecha = () => jest.useFakeTimers({
  now: new Date(FECHA_PRUEBA),
  doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
    'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance', 'hrtime']
})

// ---------- Ayudas para las pruebas por requerimiento (cliente / veterinario / administrador) ----------

// Regla de la BD simulada: el usuario que inicia sesión como veterinario tiene perfil con id 5
const PERFIL_VET = [/FROM veterinario WHERE ID_usuario/, [{ ID_veterinario: 5, Cargo: 'Veterinario', Especialidad: 'Nutrición' }]]
// Regla comodín (va al final): cualquier otra consulta responde con una lista vacía
const TODO_VACIO = [/./, []]

// ¿Se intentó escribir en la BD (INSERT / UPDATE / DELETE)? Sirve para probar que un 403 "no modifica datos".
const escrituras = () => db.query.mock.calls.filter(c => /^\s*(INSERT|UPDATE|DELETE)/i.test(c[0]))
const huboEscrituras = () => escrituras().length > 0

// BRECHA = criterio del documento de requerimientos (ERS) que el backend todavía NO cumple.
//   - Normal (npm test):          la prueba usa test.failing → pasa mientras el backend siga incumpliendo el criterio.
//                                 Cuando se corrija el backend, la prueba "falla" y avisa que ya se puede
//                                 convertir en una prueba normal (cambiar brecha(...) por test(...)).
//   - Para ver el detalle:        npm run test:brechas  → las brechas se ejecutan como pruebas normales y fallan
//                                 mostrando qué se esperaba y qué hace hoy el backend.
const brecha = (nombre, fn, tiempo) => {
  const titulo = 'BRECHA · ' + nombre
  return process.env.VER_BRECHAS ? test(titulo, fn, tiempo) : test.failing(titulo, fn, tiempo)
}

module.exports = {
  auth, mockDb, consultasQue, falla, congelarFecha,
  PERFIL_VET, TODO_VACIO, escrituras, huboEscrituras, brecha
}
