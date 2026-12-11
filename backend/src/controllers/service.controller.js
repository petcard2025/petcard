// CONTROLADOR DE SERVICIOS - CRUD de servicios (solo admin)
const db = require('../config/database')
const { validarServicio } = require('../utils/validators')

// Precio vacio (undefined, null o "") -> null; si no, numero
const precioONull = (p) => (p === undefined || p === null || p === '' ? null : Number(p))

// OBTENER TODOS LOS SERVICIOS - Publico (sin autenticacion)
async function getServices(req, res) {
  db.query('SELECT * FROM servicio', (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
}

// CREAR SERVICIO - Solo admin
async function createService(req, res) {
  const error = validarServicio(req.body)
  if (error) return res.status(400).json({ error })
  const { Nombre, Descripcion, Categoria, Precio } = req.body
  db.query(
    'INSERT INTO servicio (Nombre, Descripcion, Categoria, Precio) VALUES (?,?,?,?)',
    [Nombre.trim(), Descripcion ?? null, Categoria ?? null, precioONull(Precio)],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ ID_servicio: result.insertId, ...req.body })
    }
  )
}

// ACTUALIZAR SERVICIO - Solo admin
async function updateService(req, res) {
  const error = validarServicio(req.body)
  if (error) return res.status(400).json({ error })
  const { Nombre, Descripcion, Categoria, Precio } = req.body
  // Si no llega precio, COALESCE conserva el que ya tenia
  db.query(
    'UPDATE servicio SET Nombre=?, Descripcion=?, Categoria=?, Precio=COALESCE(?, Precio) WHERE ID_servicio=?',
    [Nombre.trim(), Descripcion ?? null, Categoria ?? null, precioONull(Precio), req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Servicio actualizado' })
    }
  )
}

// ELIMINAR SERVICIO - Solo admin
async function deleteService(req, res) {
  db.query('DELETE FROM servicio WHERE ID_servicio=?', [req.params.id], (err) => {
    if (err) {
      // 23503 = PostgreSQL, ER_ROW_IS_REFERENCED_2 = MySQL (llave foranea en uso)
      if (err.code === '23503' || err.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({ error: 'No se puede eliminar el servicio porque tiene citas, vacunas o planes asociados.' })
      }
      return res.status(500).json({ error: err.message })
    }
    res.json({ message: 'Servicio eliminado' })
  })
}

module.exports = { getServices, createService, updateService, deleteService }