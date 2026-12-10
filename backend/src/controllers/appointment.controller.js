// CONTROLADOR DE CITAS - Gestión con permisos de cliente, veterinario y admin.
const db = require('../config/database')
const { crearEventoCalendar } = require('../services/google-calendar.service')
const { crearNotificacionAutomatica } = require('../services/notification.service')
const { validarFechaCita } = require('../utils/validators')

const CANCELLED_STATES = "LOWER(COALESCE(Estado, '')) NOT IN ('cancelada', 'cancelado')"

async function getAppointments(req, res) {
  let sql = `SELECT ci.ID_cita, ci.ID_cliente, ci.ID_mascota, ci.ID_servicio, ci.ID_veterinario,
            ci.Fecha, ci.Hora, ci.Motivo, ci.Observaciones, ci.Estado,
            m.Nombre AS Nombre_mascota, u.Nombre AS Nombre_cliente,
            s.Nombre AS Nombre_servicio, uv.Nombre AS Nombre_veterinario
     FROM cita ci
     JOIN mascota m ON ci.ID_mascota = m.ID_mascota
     JOIN cliente c ON ci.ID_cliente = c.ID_cliente
     JOIN usuario u ON c.ID_usuario = u.ID_usuario
     JOIN servicio s ON ci.ID_servicio = s.ID_servicio
     JOIN veterinario v ON ci.ID_veterinario = v.ID_veterinario
     JOIN usuario uv ON v.ID_usuario = uv.ID_usuario`
  const params = []
  if (req.usuario.Rol === 'cliente') {
    sql += ' WHERE ci.ID_cliente = (SELECT ID_cliente FROM cliente WHERE ID_usuario = ?)'
    params.push(req.usuario.ID_usuario)
  } else if (req.usuario.Rol === 'veterinario') {
    sql += ' WHERE ci.ID_veterinario = ?'
    params.push(req.veterinario.ID_veterinario)
  } else if (req.usuario.Rol !== 'administrador') {
    return res.status(403).json({ error: 'Rol sin acceso a la agenda de citas.' })
  }
  sql += ' ORDER BY ci.Fecha DESC, ci.Hora DESC'
  db.query(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message })
    return res.json(rows)
  })
}

async function getHorasOcupadas(req, res) {
  const { ID_veterinario, Fecha } = req.query
  if (!ID_veterinario || !Fecha) return res.status(400).json({ error: 'Se requieren ID_veterinario y Fecha' })
  db.query(
    `SELECT Hora FROM cita WHERE ID_veterinario = ? AND Fecha = ? AND ${CANCELLED_STATES}`,
    [ID_veterinario, Fecha],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message })
      return res.json({ horasOcupadas: rows.map(row => row.Hora) })
    }
  )
}

function validarCamposCita(datos) {
  const errFecha = validarFechaCita(datos.Fecha)
  if (errFecha) return errFecha
  if (!datos.Hora || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(datos.Hora))) {
    return 'La hora de la cita no es válida.'
  }
  if (!datos.ID_veterinario) return 'Se requiere un veterinario asignado.'
  return null
}

function checkSlot(ID_veterinario, Fecha, Hora, idActual, callback) {
  const exclusion = idActual ? ' AND ID_cita <> ?' : ''
  const params = [ID_veterinario, Fecha, Hora]
  if (idActual) params.push(idActual)
  db.query(
    `SELECT ID_cita FROM cita WHERE ID_veterinario=? AND Fecha=? AND Hora=? AND ${CANCELLED_STATES}${exclusion}`,
    params,
    (err, rows) => {
      if (err) return callback(err)
      if (rows.length) return callback(null, false)
      return callback(null, true)
    }
  )
}

function crearCitaConCliente(req, res, cita) {
  if (req.usuario.Rol === 'cliente') {
    db.query('SELECT ID_cliente FROM cliente WHERE ID_usuario=?', [req.usuario.ID_usuario], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message })
      if (!rows.length) return res.status(403).json({ error: 'El usuario no tiene perfil de cliente.' })
      cita.ID_cliente = rows[0].ID_cliente // Nunca se confía en el ID_cliente enviado por el navegador.
      db.query('SELECT ID_mascota FROM mascota WHERE ID_mascota=? AND ID_cliente=?', [cita.ID_mascota, cita.ID_cliente], (petError, pets) => {
        if (petError) return res.status(500).json({ error: petError.message })
        if (!pets.length) return res.status(403).json({ error: 'Solo puedes agendar citas para tus mascotas.' })
        insertarCita(req, res, cita)
      })
    })
    return
  }
  if (req.usuario.Rol !== 'administrador') return res.status(403).json({ error: 'Solo clientes y administradores pueden crear citas.' })
  insertarCita(req, res, cita)
}

function insertarCita(req, res, cita) {
  checkSlot(cita.ID_veterinario, cita.Fecha, cita.Hora, null, (checkError, disponible) => {
    if (checkError) return res.status(500).json({ error: checkError.message })
    if (!disponible) return res.status(409).json({ error: 'El veterinario ya tiene una cita activa en esa fecha y hora.' })
    db.query(
      'INSERT INTO cita (ID_cliente, ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones) VALUES (?,?,?,?,?,?,?,?)',
      [cita.ID_cliente, cita.ID_mascota, cita.ID_servicio, cita.ID_veterinario, cita.Fecha, cita.Hora, cita.Motivo, cita.Observaciones],
      async (err, result) => {
        if (err) {
          if (err.code === '23505') return res.status(409).json({ error: 'El veterinario ya tiene una cita activa en esa fecha y hora.' })
          return res.status(500).json({ error: err.message })
        }
        const ID_cita = result.insertId
        // Calendario y aviso son integraciones auxiliares: no invalidan la cita guardada.
        try {
          const googleEventId = await crearEventoCalendar({ Fecha: cita.Fecha, Hora: cita.Hora, Motivo: cita.Motivo, Observaciones: cita.Observaciones })
          db.query('UPDATE cita SET Google_Event_ID=? WHERE ID_cita=?', [googleEventId, ID_cita], () => {})
        } catch (error) {
          console.error('Error Google Calendar:', error.message)
        }
        db.query(
          `SELECT c.ID_usuario, m.Nombre AS Nombre_mascota, s.Nombre AS Nombre_servicio
           FROM cliente c JOIN mascota m ON m.ID_mascota=? JOIN servicio s ON s.ID_servicio=?
           WHERE c.ID_cliente=?`,
          [cita.ID_mascota, cita.ID_servicio, cita.ID_cliente],
          (notifyError, owners) => {
            if (!notifyError && owners.length) {
              const owner = owners[0]
              Promise.resolve(crearNotificacionAutomatica(owner.ID_usuario, `Cita agendada para ${owner.Nombre_mascota || 'tu mascota'} el ${cita.Fecha} a las ${cita.Hora}.`, 'cita', 'Sistema'))
                .catch(error => console.error('Error creando notificacion de cita:', error.message))
            }
          }
        )
        return res.status(201).json({ ID_cita, ...cita })
      }
    )
  })
}

async function createAppointment(req, res) {
  const { ID_cliente, ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones } = req.body
  if (!ID_mascota || !ID_servicio) return res.status(400).json({ error: 'Mascota y servicio son obligatorios.' })
  const cita = { ID_cliente, ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones }
  const errDatos = validarCamposCita(cita)
  if (errDatos) return res.status(400).json({ error: errDatos })
  return crearCitaConCliente(req, res, cita)
}

function autorizarCita(req, res, callback) {
  const rol = req.usuario.Rol
  if (!['cliente', 'veterinario', 'administrador'].includes(rol)) return res.status(403).json({ error: 'Rol sin permisos para gestionar citas.' })
  db.query('SELECT ID_cita, ID_cliente, ID_veterinario FROM cita WHERE ID_cita=?', [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message })
    if (!rows.length) return res.status(404).json({ error: 'Cita no encontrada.' })
    const appointment = rows[0]
    if (rol === 'administrador') return callback(null, { autorizado: true, appointment })
    if (rol === 'veterinario' && appointment.ID_veterinario !== req.veterinario?.ID_veterinario) {
      return res.status(403).json({ error: 'No puedes gestionar citas asignadas a otro veterinario.' })
    }
    if (rol === 'cliente') {
      return db.query('SELECT ID_cliente FROM cliente WHERE ID_usuario=?', [req.usuario.ID_usuario], (clientError, clients) => {
        if (clientError) return res.status(500).json({ error: clientError.message })
        if (!clients.length || clients[0].ID_cliente !== appointment.ID_cliente) {
          return res.status(403).json({ error: 'Solo puedes gestionar tus propias citas.' })
        }
        return callback(null, { autorizado: true, appointment })
      })
    }
    return callback(null, { autorizado: true, appointment })
  })
}

const CLIENT_FIELDS = ['ID_servicio', 'Fecha', 'Hora', 'Motivo', 'Observaciones']
const VET_FIELDS = ['ID_servicio', 'Fecha', 'Hora', 'Motivo', 'Observaciones', 'Estado']
const ADMIN_FIELDS = ['ID_cliente', 'ID_mascota', 'ID_servicio', 'ID_veterinario', 'Fecha', 'Hora', 'Motivo', 'Observaciones', 'Estado']

function editAppointment(req, res, partial) {
  autorizarCita(req, res, (_error, permission) => {
    if (!permission) return
    const rol = req.usuario.Rol
    const allowed = rol === 'administrador' ? ADMIN_FIELDS : rol === 'veterinario' ? VET_FIELDS : CLIENT_FIELDS
    const values = {}
    for (const key of allowed) if (req.body[key] !== undefined) values[key] = req.body[key]
    if (!partial) {
      // PUT comparte la lista permitida y procesa todos los campos recibidos.
      for (const key of allowed) if (req.body[key] === null) values[key] = null
    }
    const keys = Object.keys(values)
    if (!keys.length) return res.status(400).json({ error: 'No hay campos permitidos para actualizar.' })
    if (values.Fecha !== undefined) {
      const fechaError = validarFechaCita(values.Fecha, { permitirPasado: true })
      if (fechaError) return res.status(400).json({ error: fechaError })
    }
    const idVet = values.ID_veterinario || permission.appointment?.ID_veterinario || req.veterinario?.ID_veterinario
    const fecha = values.Fecha || permission.appointment?.Fecha
    const hora = values.Hora || permission.appointment?.Hora
    const requiereDisponibilidad = (values.Fecha !== undefined || values.Hora !== undefined || values.ID_veterinario !== undefined)
    const ejecutar = () => {
      const set = keys.map(key => `${key}=?`).join(', ')
      const params = [...keys.map(key => values[key]), req.params.id]
      db.query(`UPDATE cita SET ${set} WHERE ID_cita=?`, params, err => {
        if (err?.code === '23505') return res.status(409).json({ error: 'El veterinario ya tiene una cita activa en esa fecha y hora.' })
        if (err) return res.status(500).json({ error: err.message })
        return res.json({ message: partial ? 'Cita actualizada parcialmente' : 'Cita actualizada' })
      })
    }
    if (!requiereDisponibilidad) return ejecutar()
    if (!idVet || !fecha || !hora) return res.status(400).json({ error: 'Veterinario, fecha y hora son necesarios para comprobar disponibilidad.' })
    checkSlot(idVet, fecha, hora, req.params.id, (checkError, disponible) => {
      if (checkError) return res.status(500).json({ error: checkError.message })
      if (!disponible) return res.status(409).json({ error: 'El veterinario ya tiene una cita activa en esa fecha y hora.' })
      return ejecutar()
    })
  })
}

async function updateAppointment(req, res) { return editAppointment(req, res, false) }
async function patchAppointment(req, res) {
  if (!req.body || !Object.keys(req.body).length) return res.status(400).json({ error: 'No hay campos para actualizar.' })
  return editAppointment(req, res, true)
}

async function deleteAppointment(req, res) {
  return autorizarCita(req, res, () => {
    db.query("UPDATE cita SET Estado='Cancelada' WHERE ID_cita=?", [req.params.id], err => {
      if (err) return res.status(500).json({ error: err.message })
      return res.json({ message: 'Cita cancelada' })
    })
  })
}

module.exports = { getAppointments, getHorasOcupadas, createAppointment, updateAppointment, patchAppointment, deleteAppointment }
