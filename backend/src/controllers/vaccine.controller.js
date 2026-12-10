// CONTROLADOR DE VACUNAS - Gestion de carnet de vacunas
const db = require('../config/database')
const { crearNotificacionAutomatica } = require('../services/notification.service')

function authorizeVaccine(req, res, next) {
  if (req.usuario?.Rol === 'administrador') return next()
  if (req.usuario?.Rol !== 'veterinario' || !req.veterinario?.ID_veterinario) {
    return res.status(403).json({ error: 'No tienes permiso para modificar este registro de vacunación.' })
  }
  db.query(
    'SELECT 1 FROM veterinario_carnetvacunas WHERE ID_carnetVacunas=? AND ID_veterinario=?',
    [req.params.id, req.veterinario.ID_veterinario],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message })
      if (!rows.length) return res.status(403).json({ error: 'Solo puedes modificar vacunas registradas por ti.' })
      return next()
    }
  )
}

// OBTENER TODAS LAS VACUNAS - Con datos de mascota y servicio
async function getVaccines(req, res) {
  db.query(
    `SELECT cv.*, m.Nombre AS Nombre_mascota, s.Nombre AS Nombre_servicio
     FROM carnetvacunas cv
     JOIN mascota m ON cv.ID_mascota = m.ID_mascota
     JOIN servicio s ON cv.ID_servicio = s.ID_servicio
     LEFT JOIN veterinario_carnetvacunas vcv ON vcv.ID_carnetVacunas = cv.ID_carnetVacunas
     LEFT JOIN veterinario v ON v.ID_veterinario = vcv.ID_veterinario
     LEFT JOIN usuario uv ON uv.ID_usuario = v.ID_usuario`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
}

// OBTENER VACUNAS POR MASCOTA - Historial de vacunacion de una mascota
async function getVaccinesByPet(req, res) {
  if (!req.usuario || !['cliente', 'veterinario', 'administrador'].includes(req.usuario.Rol)) {
    return res.status(403).json({ error: 'Rol sin acceso al historial de vacunación.' })
  }
  let sql = `SELECT cv.*, vcv.ID_veterinario, uv.Nombre AS Nombre_profesional
     FROM carnetvacunas cv
     LEFT JOIN veterinario_carnetvacunas vcv ON vcv.ID_carnetVacunas = cv.ID_carnetVacunas
     LEFT JOIN veterinario v ON v.ID_veterinario = vcv.ID_veterinario
     LEFT JOIN usuario uv ON uv.ID_usuario = v.ID_usuario
     WHERE cv.ID_mascota=?`
  const params = [req.params.id_mascota]
  if (req.usuario.Rol === 'cliente') {
    sql += ' AND EXISTS (SELECT 1 FROM mascota m JOIN cliente c ON c.ID_cliente=m.ID_cliente WHERE m.ID_mascota=cv.ID_mascota AND c.ID_usuario=?)'
    params.push(req.usuario.ID_usuario)
  }
  sql += ' ORDER BY cv.Fecha_aplicacion DESC, cv.Proxima_dosis ASC'
  db.query(
    sql,
    params, (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
    }
  )
}

// REGISTRAR VACUNA - Con notificacion automatica al dueño
async function createVaccine(req, res) {
  const { ID_mascota, ID_servicio, Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Observaciones } = req.body
  const ID_veterinario = req.veterinario?.ID_veterinario || req.body.ID_veterinario
  const Estado = req.body.Estado || (Fecha_aplicacion ? 'Aplicada' : 'Programada')
  if (!ID_mascota || !ID_servicio || !Nombre_vacuna || !Lote || !ID_veterinario) {
    return res.status(400).json({ error: 'Mascota, servicio, vacuna, lote y profesional responsable son obligatorios.' })
  }
  if (['aplicada', 'completada', 'completo'].includes(Estado.toLowerCase()) && !Fecha_aplicacion) {
    return res.status(400).json({ error: 'Una vacuna aplicada debe incluir la fecha de aplicación.' })
  }
  if (['programada', 'pendiente'].includes(Estado.toLowerCase()) && Fecha_aplicacion) {
    return res.status(400).json({ error: 'Una vacuna programada no puede tener fecha de aplicación.' })
  }
  db.query(
    'INSERT INTO carnetvacunas (ID_mascota, ID_servicio, Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones) VALUES (?,?,?,?,?,?,?,?)',
    [ID_mascota, ID_servicio, Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones],
    async (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      
      const ID_carnetVacunas = result.insertId
      db.query(
        'INSERT INTO veterinario_carnetvacunas (ID_veterinario, ID_carnetVacunas) VALUES (?,?)',
        [ID_veterinario, ID_carnetVacunas],
        (linkError) => {
          if (linkError) {
            // Evita dejar una vacuna sin responsable si falla la trazabilidad.
            db.query('DELETE FROM carnetvacunas WHERE ID_carnetVacunas=?', [ID_carnetVacunas], () => {})
            return res.status(500).json({ error: 'No se pudo asociar el profesional responsable.' })
          }
          // La notificación incluye la próxima fecha para que el dueño pueda anticipar la dosis.
          db.query(
            `SELECT c.ID_usuario, m.Nombre AS Nombre_mascota
             FROM mascota m JOIN cliente c ON c.ID_cliente = m.ID_cliente
             WHERE m.ID_mascota = ?`,
            [ID_mascota],
            (errQ, rows) => {
              if (!errQ && rows.length && Proxima_dosis) {
                const { ID_usuario, Nombre_mascota } = rows[0]
                const accion = Fecha_aplicacion ? 'aplicada' : 'programada'
                const mensaje = 'Vacuna "' + Nombre_vacuna + '" ' + accion + ' para ' + (Nombre_mascota || 'tu mascota') + '. Próxima dosis: ' + Proxima_dosis + '.'
                Promise.resolve(crearNotificacionAutomatica(ID_usuario, mensaje, 'vacuna', 'Sistema'))
                  .catch(error => console.error('Error creando notificacion de vacuna:', error.message))
              }
            }
          )
          res.status(201).json({ ID_carnetVacunas, ...req.body, Estado, ID_veterinario })
        }
      )
    }
  )
}

// ACTUALIZAR VACUNA - Edita datos de una vacuna
async function updateVaccine(req, res) {
  const { Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones } = req.body
  db.query(
    'UPDATE carnetvacunas SET Nombre_vacuna=?, Lote=?, Fecha_aplicacion=?, Proxima_dosis=?, Estado=?, Observaciones=? WHERE ID_carnetVacunas=?',
    [Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Vacuna actualizada' })
    }
  )
}

// ELIMINAR VACUNA - Elimina el registro
async function deleteVaccine(req, res) {
  db.query('DELETE FROM carnetvacunas WHERE ID_carnetVacunas=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ message: 'Vacuna eliminada' })
  })
}

module.exports = { getVaccines, getVaccinesByPet, createVaccine, updateVaccine, deleteVaccine, authorizeVaccine }
