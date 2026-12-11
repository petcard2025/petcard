// Cobertura · Capa de compatibilidad con PostgreSQL (src/config/database.js).
// Se simula 'pg': no se abre ninguna conexión real.
const RUTA = '../../../backend/src/config/database'

let poolQuery, setTypeParser

function cargar({ conexion = Promise.resolve({ rows: [] }) } = {}) {
  jest.resetModules()
  poolQuery = jest.fn()
  poolQuery.mockReturnValueOnce(conexion) // el "SELECT 1" que hace al arrancar
  setTypeParser = jest.fn()
  jest.doMock('pg', () => ({ Pool: jest.fn(() => ({ query: poolQuery })), types: { setTypeParser } }))
  jest.doMock('dotenv', () => ({ config: jest.fn() }))
  return require(RUTA)
}
const esperar = () => new Promise(r => setImmediate(r))

beforeEach(() => {
  process.env.DATABASE_URL = 'postgres://x'
  jest.spyOn(console, 'log').mockImplementation(() => {})
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('arranque', () => {
  test('sin DATABASE_URL termina el proceso', () => {
    delete process.env.DATABASE_URL
    const salir = jest.spyOn(process, 'exit').mockImplementation(() => {})
    cargar()
    expect(salir).toHaveBeenCalledWith(1)
  })

  test('DATE y TIMESTAMP se dejan como texto', () => {
    cargar()
    const parsers = Object.fromEntries(setTypeParser.mock.calls)
    expect(parsers[1082]('2026-12-01')).toBe('2026-12-01')
    expect(parsers[1114]('2026-12-01 10:00:00')).toBe('2026-12-01 10:00:00')
  })

  test('avisa cuando conecta', async () => {
    cargar()
    await esperar()
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('Conectado'))
  })

  test('avisa cuando no puede conectar', async () => {
    cargar({ conexion: Promise.reject(new Error('sin red')) })
    await esperar()
    expect(console.error).toHaveBeenCalledWith('ERROR conectando a Supabase:', 'sin red')
  })
})

describe('db.query', () => {
  test('cambia ? por $1, $2... y acepta el callback como segundo argumento', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [{ id_usuario: 1, nombre: 'Ana', otra: 'x' }] })
    const cb = jest.fn()
    db.query('SELECT * FROM usuario WHERE a = ? AND b = ?', cb)
    await esperar()
    expect(poolQuery).toHaveBeenLastCalledWith('SELECT * FROM usuario WHERE a = $1 AND b = $2', [])
    // restaura mayúsculas de las columnas conocidas y deja las demás igual
    expect(cb).toHaveBeenCalledWith(null, [{ ID_usuario: 1, Nombre: 'Ana', otra: 'x' }])
  })

  test('SELECT con parámetros', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [] })
    const cb = jest.fn()
    db.query('SELECT * FROM usuario WHERE id = ?', [5], cb)
    await esperar()
    expect(poolQuery).toHaveBeenLastCalledWith('SELECT * FROM usuario WHERE id = $1', [5])
    expect(cb).toHaveBeenCalledWith(null, [])
  })

  test('parámetros nulos se tratan como lista vacía', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [] })
    db.query('SELECT 1', null, jest.fn())
    expect(poolQuery).toHaveBeenLastCalledWith('SELECT 1', [])
  })

  test('si pg no devuelve filas, entrega lista vacía', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({})
    const cb = jest.fn()
    db.query('SELECT 1', [], cb)
    await esperar()
    expect(cb).toHaveBeenCalledWith(null, [])
  })

  test('INSERT agrega RETURNING * y entrega insertId y affectedRows', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [{ id_cita: 42 }], rowCount: 1 })
    const cb = jest.fn()
    db.query('INSERT INTO cita (a) VALUES (?)', [1], cb)
    await esperar()
    expect(poolQuery).toHaveBeenLastCalledWith('INSERT INTO cita (a) VALUES ($1) RETURNING *', [1])
    expect(cb).toHaveBeenCalledWith(null, { affectedRows: 1, insertId: 42 })
  })

  test('INSERT que ya trae RETURNING no se modifica', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [{ id: 7 }], rowCount: 1 })
    db.query('INSERT INTO cita (a) VALUES (?) RETURNING id', [1], jest.fn())
    expect(poolQuery).toHaveBeenLastCalledWith('INSERT INTO cita (a) VALUES ($1) RETURNING id', [1])
  })

  test('INSERT sin filas devueltas deja insertId indefinido', async () => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 })
    const cb = jest.fn()
    db.query('INSERT INTO cita (a) VALUES (?)', [1], cb)
    await esperar()
    expect(cb).toHaveBeenCalledWith(null, { affectedRows: 0, insertId: undefined })
  })

  test.each(['UPDATE cita SET a=? WHERE id=?', '  DELETE FROM cita WHERE id=?'])('%s entrega affectedRows', async (sql) => {
    const db = cargar()
    poolQuery.mockResolvedValueOnce({ rows: [], rowCount: 3 })
    const cb = jest.fn()
    db.query(sql, [1, 2], cb)
    await esperar()
    expect(poolQuery.mock.calls.at(-1)[0]).not.toMatch(/RETURNING/)
    expect(cb).toHaveBeenCalledWith(null, { affectedRows: 3, insertId: undefined })
  })

  test('si falla la consulta, entrega el error al callback', async () => {
    const db = cargar()
    const error = new Error('sintaxis')
    poolQuery.mockRejectedValueOnce(error)
    const cb = jest.fn()
    db.query('SELECT 1', [], cb)
    await esperar()
    expect(cb).toHaveBeenCalledWith(error)
  })

  test('sin callback, el error solo se registra', async () => {
    const db = cargar()
    poolQuery.mockRejectedValueOnce(new Error('sin callback'))
    expect(db.query('SELECT 1')).toBeUndefined()
    await esperar()
    expect(console.error).toHaveBeenCalledWith('Error en query sin callback:', 'sin callback')
  })
})
