const express = require('express')
const { Pool, types } = require('pg')
const cors = require('cors')
const bcrypt = require('bcrypt')
const crypto = require('crypto')
const twilio = require('twilio')
const jwt = require('jsonwebtoken')
const https = require('https')
const fs = require('fs')
const path = require('path')
const rateLimit = require('express-rate-limit')
require('dotenv').config()

require('./mailer')
const authController = require('./src/controllers/auth.controller')
const { validarFechaCita } = require('./src/utils/validators')

if (!process.env.JWT_SECRET) {
  console.error('FATAL: La variable de entorno JWT_SECRET no esta definida.')
  console.error('Agrega JWT_SECRET=<secreto-largo-y-aleatorio> en tu archivo .env')
  process.exit(1)
}
//
const JWT_SECRET = process.env.JWT_SECRET

// =============================================================
// verifyToken: valida el JWT propio (web y app movil, ya que
// ambos usan /api/login)
// =============================================================
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization']
  const token = authHeader && authHeader.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'Acceso denegado. Token no proporcionado.' })

  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    req.usuario = decoded
    next()
  } catch (jwtError) {
    return res.status(403).json({ error: 'Token invalido o expirado.' })
  }
}

function verifyAdmin(req, res, next) {
  if (!req.usuario || req.usuario.Rol !== 'administrador') {
    return res.status(403).json({ error: 'Acceso denegado. Se requieren permisos de administrador.' })
  }
  next()
}

function verifyClinicalStaff(req, res, next) {
  if (!req.usuario || !['administrador', 'veterinario'].includes(req.usuario.Rol)) {
    return res.status(403).json({ error: 'Solo un veterinario o administrador puede gestionar este registro.' })
  }
  next()
}

function authorizeVaccine(req, res, next) {
  if (req.usuario?.Rol === 'administrador') return next()
  if (req.usuario?.Rol !== 'veterinario' || !req.veterinario?.ID_veterinario) {
    return res.status(403).json({ error: 'No tienes permiso para modificar este registro de vacunación.' })
  }
  db.query('SELECT 1 FROM veterinario_carnetvacunas WHERE ID_carnetVacunas=? AND ID_veterinario=?', [req.params.id, req.veterinario.ID_veterinario], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message })
    if (!rows.length) return res.status(403).json({ error: 'Solo puedes modificar vacunas registradas por ti.' })
    return next()
  })
}

// ── Middleware: carga ID_veterinario y Especialidad del usuario logueado (si es veterinario) ──
function cargarVeterinario(req, res, next) {
  if (req.usuario.Rol !== 'veterinario') return next()
  db.query(
    'SELECT ID_veterinario, Cargo, Especialidad FROM veterinario WHERE ID_usuario = ?',
    [req.usuario.ID_usuario],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message })
      if (rows.length === 0) return res.status(403).json({ error: 'No se encontro perfil de veterinario asociado.' })
      req.veterinario = rows[0]
      next()
    }
  )
}

// ── Middleware: verifica que el veterinario haya atendido esa mascota ──
function verificarVetAtendioMascota(req, res, next) {
  if (req.usuario.Rol !== 'veterinario') return next()

  const verificar = (idMascota) => {
    db.query(
      'SELECT 1 FROM cita WHERE ID_veterinario = ? AND ID_mascota = ? LIMIT 1',
      [req.veterinario.ID_veterinario, idMascota],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message })
        if (rows.length === 0) {
          return res.status(403).json({ error: 'Solo puedes modificar planes de alimentacion de mascotas que has atendido.' })
        }
        next()
      }
    )
  }

  if (req.params.id) {
    db.query(
      'SELECT ID_mascota FROM planalimentacion WHERE ID_planAlimentacion = ?',
      [req.params.id],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message })
        if (rows.length === 0) return res.status(404).json({ error: 'Plan no encontrado' })
        verificar(rows[0].ID_mascota)
      }
    )
    return
  }

  verificar(req.body.ID_mascota)
}

const { google } = require('googleapis')

async function getCalendarClient() {
  const authGoogle = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_CREDENTIALS_PATH,
    scopes: ['https://www.googleapis.com/auth/calendar']
  })
  const authClient = await authGoogle.getClient()
  return google.calendar({ version: 'v3', auth: authClient })
}

async function crearEventoCalendar(cita) {
  const calendar = await getCalendarClient()
  const fechaStr = String(cita.Fecha).substring(0, 10)
  const horaStr  = String(cita.Hora).substring(0, 5)
  const fechaInicio = new Date(`${fechaStr}T${horaStr}:00`)
  if (isNaN(fechaInicio.getTime())) throw new Error(`Fecha/Hora inválida: ${fechaStr} ${horaStr}`)
  const fechaFin = new Date(fechaInicio.getTime() + 60 * 60 * 1000)

  const event = {
    summary: `Cita PetCard — ${cita.Nombre_mascota || 'Mascota'}`,
    description: `Motivo: ${cita.Motivo || ''}\nServicio: ${cita.Nombre_servicio || ''}\nObservaciones: ${cita.Observaciones || ''}`,
    start: { dateTime: fechaInicio.toISOString(), timeZone: 'America/Bogota' },
    end:   { dateTime: fechaFin.toISOString(),   timeZone: 'America/Bogota' }
  }

  const response = await calendar.events.insert({
    calendarId: process.env.GOOGLE_CALENDAR_ID,
    resource: event
  })
  return response.data.id
}

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
)

function normalizarTelefono(telefono) {
  let num = telefono.toString().replace(/[\s\-().]/g, '')
  if (num.startsWith('+57')) {
    const digitos = num.slice(3)
    if (digitos.length === 10) return num
    return num
  }
  if (num.startsWith('57') && num.length === 12) return '+' + num
  if (num.length === 10) return '+57' + num
  if (num.startsWith('0') && num.length === 11) return '+57' + num.slice(1)
  if (num.startsWith('+')) return num
  return '+57' + num
}

async function enviarSMS(telefono, mensaje) {
  try {
    const telefonoFormateado = normalizarTelefono(telefono)
    console.log(`📞 Enviando SMS a: ${telefono} → ${telefonoFormateado}`)
    const message = await twilioClient.messages.create({
      body: mensaje,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: telefonoFormateado
    })
    console.log('✓ SMS enviado. SID:', message.sid)
    return { success: true, sid: message.sid, to: telefonoFormateado }
  } catch (error) {
    console.error('✗ Error enviando SMS:', error.message)
    return { success: false, error: error.message }
  }
}

async function crearNotificacionAutomatica(ID_usuario, mensaje, tipo, canal = 'Sistema') {
  return new Promise((resolve) => {
    db.query(
      'INSERT INTO notificacion (ID_usuario, ID_sistemaCorreo, Mensaje, Tipo, Canal, Fecha_envio) VALUES (?,?,?,?,?,NOW())',
      [ID_usuario, 1, mensaje, tipo, canal],
      async (err, result) => {
        if (err) {
          console.error('Error creando notificación automática:', err.message)
          return resolve({ success: false })
        }
        console.log(`🔔 Notificación automática creada (ID: ${result.insertId}) → Usuario ${ID_usuario}`)
        if (canal === 'SMS') {
          db.query('SELECT Telefono FROM usuario WHERE ID_usuario = ?', [ID_usuario], async (errU, rows) => {
            if (!errU && rows.length > 0 && rows[0].Telefono) {
              await enviarSMS(rows[0].Telefono, mensaje)
            }
            resolve({ success: true, ID_notificacion: result.insertId })
          })
        } else {
          resolve({ success: true, ID_notificacion: result.insertId })
        }
      }
    )
  })
}

const SALT_ROUNDS = 10

const app = express()

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://localhost:5173'
app.use(cors({
  origin: FRONTEND_URL,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}))

app.use(express.json())

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de login. Intenta de nuevo en 15 minutos.' }
})

const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes de recuperacion. Intenta de nuevo en 1 hora.' }
})

// =============================================================
// CONEXION A SUPABASE (POSTGRESQL)
// =============================================================
if (!process.env.DATABASE_URL) {
  console.error('FATAL: La variable de entorno DATABASE_URL no esta definida.')
  console.error('Agrega DATABASE_URL=<tu cadena de conexion de Supabase> en tu archivo .env')
  process.exit(1)
}

types.setTypeParser(1082, val => val) // DATE
types.setTypeParser(1114, val => val) // TIMESTAMP WITHOUT TIME ZONE

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
})

pool.query('SELECT 1')
  .then(() => console.log('✓ Conectado a Supabase (PostgreSQL) correctamente'))
  .catch(err => {
    console.error('ERROR conectando a Supabase:', err.message)
    console.error('Revisa que DATABASE_URL en tu .env sea correcta y que el proyecto de Supabase este activo.')
  })

// =============================================================
// Postgres, cuando un identificador no va entre comillas dobles,
// lo guarda y lo devuelve TODO en minusculas (ID_usuario -> id_usuario).
// Esta tabla traduce esas columnas de vuelta al mismo "PascalCase" que
// usaba mysql2, para que el resto del archivo siga funcionando.
// =============================================================
const COLUMN_CASE_MAP = {
  id_usuario: 'ID_usuario',
  id_cliente: 'ID_cliente',
  id_veterinario: 'ID_veterinario',
  id_administrador: 'ID_administrador',
  id_servicio: 'ID_servicio',
  id_mascota: 'ID_mascota',
  id_cita: 'ID_cita',
  id_carnetvacunas: 'ID_carnetVacunas',
  id_planalimentacion: 'ID_planAlimentacion',
  id_sistemacorreo: 'ID_sistemaCorreo',
  id_notificacion: 'ID_notificacion',
  nombre: 'Nombre',
  correo: 'Correo',
  telefono: 'Telefono',
  contrasena: 'Contrasena',
  rol: 'Rol',
  firebase_uid: 'firebase_uid',
  direccion: 'Direccion',
  cargo: 'Cargo',
  especialidad: 'Especialidad',
  area: 'Area',
  permisos: 'Permisos',
  descripcion: 'Descripcion',
  categoria: 'Categoria',
  precio: 'Precio',
  fecha_nacimiento: 'Fecha_nacimiento',
  especie: 'Especie',
  sexo: 'Sexo',
  foto: 'Foto',
  raza: 'Raza',
  peso: 'Peso',
  estado: 'Estado',
  fecha: 'Fecha',
  hora: 'Hora',
  motivo: 'Motivo',
  observaciones: 'Observaciones',
  google_event_id: 'Google_Event_ID',
  nombre_vacuna: 'Nombre_vacuna',
  laboratorio: 'Laboratorio',
  lote: 'Lote',
  fecha_aplicacion: 'Fecha_aplicacion',
  proxima_dosis: 'Proxima_dosis',
  tipo_dieta: 'Tipo_dieta',
  frecuencia: 'Frecuencia',
  alergias: 'Alergias',
  horario: 'Horario',
  calorias: 'Calorias',
  suplementos: 'Suplementos',
  comidas: 'Comidas',
  fecha_inicio: 'Fecha_inicio',
  fecha_fin: 'Fecha_fin',
  diagnostico: 'Diagnostico',
  revision_nutricional: 'Revision_nutricional',
  protocolo: 'Protocolo',
  mensaje: 'Mensaje',
  tipo: 'Tipo',
  canal: 'Canal',
  fecha_envio: 'Fecha_envio',
  leida: 'Leida',
  fecha_lectura: 'Fecha_lectura',
  nombre_dueno: 'Nombre_dueno',
  nombre_mascota: 'Nombre_mascota',
  nombre_cliente: 'Nombre_cliente',
  nombre_servicio: 'Nombre_servicio',
  nombre_veterinario: 'Nombre_veterinario',
  nombre_usuario: 'Nombre_usuario'
}

function restaurarMayusculas(row) {
  const nuevo = {}
  for (const key of Object.keys(row)) {
    nuevo[COLUMN_CASE_MAP[key] || key] = row[key]
  }
  return nuevo
}

// =============================================================
// "db" - capa de compatibilidad para no reescribir cada ruta.
// =============================================================
const db = {
  query(sql, paramsOrCallback, maybeCallback) {
    let params = []
    let callback
    if (typeof paramsOrCallback === 'function') {
      callback = paramsOrCallback
    } else {
      params = paramsOrCallback || []
      callback = maybeCallback
    }

    let index = 0
    const pgSql = sql.replace(/\?/g, () => `$${++index}`)

    const esInsert = /^\s*INSERT\s+INTO/i.test(pgSql)
    const esUpdateODelete = /^\s*(UPDATE|DELETE)/i.test(pgSql)
    const sqlFinal = (esInsert && !/RETURNING/i.test(pgSql)) ? `${pgSql} RETURNING *` : pgSql

    const promesa = pool.query(sqlFinal, params)

    if (!callback) {
      promesa.catch(err => console.error('Error en query sin callback:', err.message))
      return
    }

    promesa
      .then((pgResult) => {
        const filas = (pgResult.rows || []).map(restaurarMayusculas)

        if (esInsert || esUpdateODelete) {
          const result = {
            affectedRows: pgResult.rowCount,
            insertId: esInsert && filas[0] ? Object.values(pgResult.rows[0])[0] : undefined
          }
          callback(null, result)
        } else {
          callback(null, filas)
        }
      })
      .catch((err) => callback(err))
  }
}

// =============================================================
// USUARIOS
// =============================================================
app.get('/api/usuarios', verifyToken, verifyAdmin, (req, res) => {
  db.query('SELECT ID_usuario, Nombre, Correo, Telefono, Rol FROM usuario', (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

app.post('/api/usuarios', async (req, res) => {
  const { Nombre, Correo, Telefono, Contrasena, Rol } = req.body
  if (!Nombre || !Correo || !Contrasena || !Rol) return res.status(400).json({ error: 'Faltan campos obligatorios' })
  if (Rol !== 'cliente') return res.status(403).json({ error: 'El registro público solo permite crear cuentas de cliente.' })
  try {
    const hashedPassword = await bcrypt.hash(Contrasena, SALT_ROUNDS)
    db.query(
      'INSERT INTO usuario (Nombre, Correo, Telefono, Contrasena, Rol) VALUES (?,?,?,?,?)',
      [Nombre, Correo, Telefono, hashedPassword, Rol],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message })
        res.json({ ID_usuario: result.insertId, Nombre, Correo, Telefono, Rol })
      }
    )
  } catch (error) {
    res.status(500).json({ error: 'Error al encriptar la contrasena' })
  }
})

app.put('/api/usuarios/:id', verifyToken, verifyAdmin, (req, res) => {
  const { Nombre, Rol } = req.body
  db.query(
    'UPDATE usuario SET Nombre=?, Rol=? WHERE ID_usuario=?',
    [Nombre, Rol, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Usuario actualizado' })
    }
  )
})

app.delete('/api/usuarios/:id', verifyToken, verifyAdmin, (req, res) => {
  db.query('DELETE FROM usuario WHERE ID_usuario=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ message: 'Usuario eliminado' })
  })
})

// =============================================================
// LOGIN (web — sin cambios)
// =============================================================
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const { Correo, Contrasena } = req.body
  try {
    db.query(
      'SELECT ID_usuario, Nombre, Correo, Telefono, Rol, Contrasena FROM usuario WHERE Correo=?',
      [Correo],
      async (err, results) => {
        if (err) return res.status(500).json({ error: err.message })
        if (results.length === 0) return res.status(401).json({ error: 'Correo o contrasena incorrectos' })
        const usuario = results[0]
        let isPasswordValid = false
        const storedPassword = usuario.Contrasena || ''
        if (storedPassword.startsWith('$2')) {
          isPasswordValid = await bcrypt.compare(Contrasena, storedPassword)
        } else {
          isPasswordValid = Contrasena === storedPassword
        }
        if (!isPasswordValid) return res.status(401).json({ error: 'Correo o contrasena incorrectos' })
        if (!storedPassword.startsWith('$2')) {
          const newHash = await bcrypt.hash(Contrasena, SALT_ROUNDS)
          db.query('UPDATE usuario SET Contrasena=? WHERE ID_usuario=?', [newHash, usuario.ID_usuario], (err) => {
            if (err) console.error('Error actualizando hash:', err.message)
          })
        }
        const usuarioSeguro = { ID_usuario: usuario.ID_usuario, Nombre: usuario.Nombre, Correo: usuario.Correo, Telefono: usuario.Telefono, Rol: usuario.Rol }
        const token = jwt.sign(
          { ID_usuario: usuario.ID_usuario, Nombre: usuario.Nombre, Correo: usuario.Correo, Rol: usuario.Rol },
          JWT_SECRET,
          { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
        )
        res.json({ message: 'Login exitoso', token, usuario: usuarioSeguro })
      }
    )
  } catch (error) {
    res.status(500).json({ error: 'Error al procesar el login' })
  }
})

app.post('/api/auth/login-admin', loginLimiter, async (req, res) => {
  const { Correo, Contrasena } = req.body
  try {
    db.query(
      'SELECT ID_usuario, Nombre, Correo, Telefono, Rol, Contrasena FROM usuario WHERE Correo=?',
      [Correo],
      async (err, results) => {
        if (err) return res.status(500).json({ error: err.message })
        if (results.length === 0) return res.status(401).json({ error: 'Correo o contrasena incorrectos' })
        const usuario = results[0]
        let isPasswordValid = false
        const storedPassword = usuario.Contrasena || ''
        if (storedPassword.startsWith('$2')) {
          isPasswordValid = await bcrypt.compare(Contrasena, storedPassword)
        } else {
          isPasswordValid = Contrasena === storedPassword
        }
        if (!isPasswordValid) return res.status(401).json({ error: 'Correo o contrasena incorrectos' })
        if (usuario.Rol !== 'administrador' && usuario.Rol !== 'veterinario') {
          return res.status(403).json({ error: 'Esta cuenta no tiene permisos de acceso al panel.' })
        }
        if (!storedPassword.startsWith('$2')) {
          const newHash = await bcrypt.hash(Contrasena, SALT_ROUNDS)
          db.query('UPDATE usuario SET Contrasena=? WHERE ID_usuario=?', [newHash, usuario.ID_usuario], (err) => {
            if (err) console.error('Error actualizando hash:', err.message)
          })
        }
        const usuarioSeguro = { ID_usuario: usuario.ID_usuario, Nombre: usuario.Nombre, Correo: usuario.Correo, Telefono: usuario.Telefono, Rol: usuario.Rol }
        const token = jwt.sign(
          { ID_usuario: usuario.ID_usuario, Nombre: usuario.Nombre, Correo: usuario.Correo, Rol: usuario.Rol },
          JWT_SECRET,
          { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
        )
        res.json({ message: 'Login admin exitoso', token, usuario: usuarioSeguro })
      }
    )
  } catch (error) {
    res.status(500).json({ error: 'Error al procesar el login' })
  }
})

// =============================================================
// 🔥 RECUPERACION DE CONTRASEÑA — Usa el controlador de auth
// =============================================================
app.post('/api/auth/forgot-password', forgotPasswordLimiter, authController.forgotPassword)

app.post('/api/auth/reset-password', authController.resetPassword)

// =============================================================
// CLIENTES
// =============================================================
app.get('/api/clientes', verifyToken, verifyAdmin, (req, res) => {
  db.query(
    `SELECT c.ID_cliente, c.Direccion, u.Nombre, u.Correo, u.Telefono
     FROM cliente c JOIN usuario u ON c.ID_usuario = u.ID_usuario`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

app.post('/api/clientes', (req, res) => {
  const { Direccion, ID_usuario } = req.body
  db.query('INSERT INTO cliente (Direccion, ID_usuario) VALUES (?,?)', [Direccion, ID_usuario], (err, result) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ ID_cliente: result.insertId, Direccion, ID_usuario })
  })
})

app.get('/api/clientes/usuario/:id_usuario', verifyToken, (req, res) => {
  db.query('SELECT * FROM cliente WHERE ID_usuario=?', [req.params.id_usuario], (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

// =============================================================
// MASCOTAS
// =============================================================
app.get('/api/mascotas', verifyToken, verifyAdmin, (req, res) => {
  db.query(
    `SELECT m.*, u.Nombre AS Nombre_dueno
     FROM mascota m
     JOIN cliente c ON m.ID_cliente = c.ID_cliente
     JOIN usuario u ON c.ID_usuario = u.ID_usuario
     WHERE m.Estado = 'activo'`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

app.get('/api/mascotas/cliente/:id_cliente', verifyToken, (req, res) => {
 db.query('SELECT * FROM mascota WHERE ID_cliente=? AND Estado=\'activo\'', [req.params.id_cliente], (err, results) => {
  if (err) return res.status(500).json({ error: err.message })
  res.json(results)
})
})

app.post('/api/mascotas', verifyToken, (req, res) => {
  const { ID_cliente, Fecha_nacimiento, Nombre, Especie, Sexo, Foto, Raza, Peso } = req.body
  db.query(
    'INSERT INTO mascota (ID_cliente, Fecha_nacimiento, Nombre, Especie, Sexo, Foto, Raza, Peso) VALUES (?,?,?,?,?,?,?,?)',
    [ID_cliente, Fecha_nacimiento, Nombre, Especie, Sexo, Foto, Raza, Peso],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ ID_mascota: result.insertId, ...req.body })
    }
  )
})

app.put('/api/mascotas/:id', verifyToken, (req, res) => {
  const { Fecha_nacimiento, Nombre, Especie, Sexo, Foto, Raza, Peso } = req.body
  db.query(
    'UPDATE mascota SET Fecha_nacimiento=?, Nombre=?, Especie=?, Sexo=?, Foto=?, Raza=?, Peso=? WHERE ID_mascota=?',
    [Fecha_nacimiento, Nombre, Especie, Sexo, Foto, Raza, Peso, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Mascota actualizada' })
    }
  )
})

app.delete('/api/mascotas/:id', verifyToken, (req, res) => {
  db.query('UPDATE mascota SET Estado=\'inactivo\' WHERE ID_mascota=?', [req.params.id], (err) => {
  if (err) return res.status(500).json({ error: err.message })
  res.json({ message: 'Mascota desactivada' })
})
})

// =============================================================
// VETERINARIOS
// =============================================================
app.get('/api/veterinarios', verifyToken, (req, res) => {
  db.query(
    `SELECT v.ID_veterinario, v.Cargo, v.Especialidad, u.Nombre, u.Correo, u.Telefono
     FROM veterinario v JOIN usuario u ON v.ID_usuario = u.ID_usuario`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

// =============================================================
// SERVICIOS
// =============================================================
app.get('/api/servicios', (req, res) => {
  db.query('SELECT * FROM servicio', (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

app.post('/api/servicios', verifyToken, verifyAdmin, (req, res) => {
  const { Nombre, Descripcion, Categoria } = req.body
  db.query(
    'INSERT INTO servicio (Nombre, Descripcion, Categoria) VALUES (?,?,?)',
    [Nombre, Descripcion, Categoria],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ ID_servicio: result.insertId, ...req.body })
    }
  )
})

app.put('/api/servicios/:id', verifyToken, verifyAdmin, (req, res) => {
  const { Nombre, Descripcion, Categoria } = req.body
  db.query(
    'UPDATE servicio SET Nombre=?, Descripcion=?, Categoria=? WHERE ID_servicio=?',
    [Nombre, Descripcion, Categoria, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Servicio actualizado' })
    }
  )
})

app.delete('/api/servicios/:id', verifyToken, verifyAdmin, (req, res) => {
  db.query('DELETE FROM servicio WHERE ID_servicio=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ message: 'Servicio eliminado' })
  })
})

// =============================================================
// CITAS
// =============================================================
app.get('/api/citas', verifyToken, cargarVeterinario, (req, res) => {
  let sql = `SELECT ci.ID_cita, ci.ID_cliente, ci.ID_mascota, ci.ID_servicio, ci.ID_veterinario,
            ci.Fecha, ci.Hora, ci.Motivo, ci.Observaciones, ci.Estado,
            m.Nombre AS Nombre_mascota,
            u.Nombre AS Nombre_cliente,
            s.Nombre AS Nombre_servicio,
            uv.Nombre AS Nombre_veterinario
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

  db.query(sql, params, (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

app.get('/api/citas/horas-ocupadas', verifyToken, (req, res) => {
  const { ID_veterinario, Fecha } = req.query
  if (!ID_veterinario || !Fecha) {
    return res.status(400).json({ error: 'Se requieren ID_veterinario y Fecha' })
  }
  db.query(
    "SELECT Hora FROM cita WHERE ID_veterinario = ? AND Fecha = ? AND LOWER(COALESCE(Estado, '')) NOT IN ('cancelada','cancelado')",
    [ID_veterinario, Fecha],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      const horasOcupadas = results.map(r => r.Hora)
      res.json({ horasOcupadas })
    }
  )
})

app.post('/api/citas', verifyToken, async (req, res) => {
  const { ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones } = req.body
  if (!['cliente', 'administrador'].includes(req.usuario.Rol)) return res.status(403).json({ error: 'Solo clientes y administradores pueden crear citas.' })
  const errorFecha = validarFechaCita(Fecha)
  if (errorFecha) return res.status(400).json({ error: errorFecha })
  if (!ID_mascota || !ID_servicio || !ID_veterinario || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(Hora || ''))) {
    return res.status(400).json({ error: 'Mascota, servicio, veterinario y una hora válida son obligatorios.' })
  }

  const registrar = ID_cliente => {
    const cita = { ID_cliente, ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones }
    db.query('SELECT ID_mascota FROM mascota WHERE ID_mascota=? AND ID_cliente=?', [ID_mascota, ID_cliente], (petError, pets) => {
      if (petError) return res.status(500).json({ error: petError.message })
      if (!pets.length) return res.status(403).json({ error: 'Solo puedes agendar citas para tus mascotas.' })
      db.query("SELECT ID_cita FROM cita WHERE ID_veterinario=? AND Fecha=? AND Hora=? AND LOWER(COALESCE(Estado,'')) NOT IN ('cancelada','cancelado')", [ID_veterinario, Fecha, Hora], (errCheck, existing) => {
        if (errCheck) return res.status(500).json({ error: errCheck.message })
        if (existing.length) return res.status(409).json({ error: 'El veterinario ya tiene una cita activa en esa fecha y hora.' })
        db.query(
          'INSERT INTO cita (ID_cliente, ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones) VALUES (?,?,?,?,?,?,?,?)',
          [ID_cliente, ID_mascota, ID_servicio, ID_veterinario, Fecha, Hora, Motivo, Observaciones],
          async (err, result) => {
            if (err) return res.status(err.code === '23505' ? 409 : 500).json({ error: err.code === '23505' ? 'El horario ya está ocupado.' : err.message })
            const ID_cita = result.insertId
            try {
              const googleEventId = await crearEventoCalendar({ Fecha, Hora, Motivo, Observaciones })
              db.query('UPDATE cita SET Google_Event_ID=? WHERE ID_cita=?', [googleEventId, ID_cita], () => {})
            } catch (error) { console.error('Error Google Calendar:', error.message) }
            db.query('SELECT ID_usuario FROM cliente WHERE ID_cliente=?', [ID_cliente], (notifyError, rows) => {
              if (!notifyError && rows.length) {
                Promise.resolve(crearNotificacionAutomatica(rows[0].ID_usuario, `Cita agendada el ${Fecha} a las ${Hora}.`, 'cita', 'Sistema')).catch(error => console.error(error.message))
              }
            })
            return res.status(201).json({ ID_cita, ...cita })
          }
        )
      })
    })
  }

  if (req.usuario.Rol === 'cliente') {
    db.query('SELECT ID_cliente FROM cliente WHERE ID_usuario=?', [req.usuario.ID_usuario], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message })
      if (!rows.length) return res.status(403).json({ error: 'El usuario no tiene perfil de cliente.' })
      registrar(rows[0].ID_cliente) // ID_cliente siempre sale de la sesión para el cliente.
    })
  } else {
    registrar(req.body.ID_cliente)
  }
})

function validarAccesoCita(req, res, callback) {
  const rol = req.usuario.Rol
  if (!['cliente', 'veterinario', 'administrador'].includes(rol)) return res.status(403).json({ error: 'Rol sin permisos para gestionar citas.' })
  db.query('SELECT ID_cita, ID_cliente, ID_veterinario, Fecha, Hora FROM cita WHERE ID_cita=?', [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message })
    if (!rows.length) return res.status(404).json({ error: 'Cita no encontrada.' })
    const cita = rows[0]
    if (rol === 'administrador') return callback(cita)
    if (rol === 'veterinario') {
      if (cita.ID_veterinario !== req.veterinario?.ID_veterinario) return res.status(403).json({ error: 'No puedes gestionar citas de otro veterinario.' })
      return callback(cita)
    }
    db.query('SELECT ID_cliente FROM cliente WHERE ID_usuario=?', [req.usuario.ID_usuario], (clientErr, clients) => {
      if (clientErr) return res.status(500).json({ error: clientErr.message })
      if (!clients.length || clients[0].ID_cliente !== cita.ID_cliente) return res.status(403).json({ error: 'Solo puedes gestionar tus propias citas.' })
      return callback(cita)
    })
  })
}

function actualizarCita(req, res, parcial) {
  return validarAccesoCita(req, res, citaActual => {
    const rol = req.usuario.Rol
    const permitidos = rol === 'administrador'
      ? ['ID_cliente', 'ID_mascota', 'ID_servicio', 'ID_veterinario', 'Fecha', 'Hora', 'Motivo', 'Observaciones', 'Estado']
      : rol === 'veterinario'
        ? ['ID_servicio', 'Fecha', 'Hora', 'Motivo', 'Observaciones', 'Estado']
        : ['ID_servicio', 'Fecha', 'Hora', 'Motivo', 'Observaciones']
    const campos = Object.fromEntries(Object.entries(req.body || {}).filter(([key]) => permitidos.includes(key)))
    const keys = Object.keys(campos)
    if (!keys.length) return res.status(400).json({ error: 'No hay campos permitidos para actualizar.' })
    if (campos.Fecha !== undefined) {
      const errorFecha = validarFechaCita(campos.Fecha, { permitirPasado: true })
      if (errorFecha) return res.status(400).json({ error: errorFecha })
    }
    const fecha = campos.Fecha || citaActual.Fecha
    const hora = campos.Hora || citaActual.Hora
    const vet = campos.ID_veterinario || citaActual.ID_veterinario
    const escribir = () => db.query(`UPDATE cita SET ${keys.map(key => `${key}=?`).join(', ')} WHERE ID_cita=?`, [...keys.map(key => campos[key]), req.params.id], err => {
      if (err?.code === '23505') return res.status(409).json({ error: 'El horario ya está ocupado.' })
      if (err) return res.status(500).json({ error: err.message })
      return res.json({ message: parcial ? 'Cita actualizada parcialmente' : 'Cita actualizada' })
    })
    if (campos.Fecha === undefined && campos.Hora === undefined && campos.ID_veterinario === undefined) return escribir()
    db.query("SELECT ID_cita FROM cita WHERE ID_veterinario=? AND Fecha=? AND Hora=? AND ID_cita<>? AND LOWER(COALESCE(Estado,'')) NOT IN ('cancelada','cancelado')", [vet, fecha, hora, req.params.id], (checkErr, rows) => {
      if (checkErr) return res.status(500).json({ error: checkErr.message })
      if (rows.length) return res.status(409).json({ error: 'El veterinario ya tiene una cita activa en esa fecha y hora.' })
      return escribir()
    })
  })
}

app.put('/api/citas/:id', verifyToken, cargarVeterinario, (req, res) => actualizarCita(req, res, false))
app.patch('/api/citas/:id', verifyToken, cargarVeterinario, (req, res) => actualizarCita(req, res, true))

app.delete('/api/citas/:id', verifyToken, cargarVeterinario, (req, res) => {
  validarAccesoCita(req, res, () => db.query("UPDATE cita SET Estado='Cancelada' WHERE ID_cita=?", [req.params.id], err => {
    if (err) return res.status(500).json({ error: err.message })
    return res.json({ message: 'Cita cancelada' })
  }))
})

// =============================================================
// CARNET DE VACUNAS
// =============================================================
app.get('/api/vacunas', verifyToken, verifyClinicalStaff, (req, res) => {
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
})

app.get('/api/vacunas/mascota/:id_mascota', verifyToken, (req, res) => {
  let sql = `SELECT cv.*, vcv.ID_veterinario, uv.Nombre AS Nombre_profesional
    FROM carnetvacunas cv
    LEFT JOIN veterinario_carnetvacunas vcv ON vcv.ID_carnetVacunas=cv.ID_carnetVacunas
    LEFT JOIN veterinario v ON v.ID_veterinario=vcv.ID_veterinario
    LEFT JOIN usuario uv ON uv.ID_usuario=v.ID_usuario
    JOIN mascota m ON m.ID_mascota=cv.ID_mascota
    WHERE cv.ID_mascota=?`
  const params = [req.params.id_mascota]
  if (req.usuario.Rol === 'cliente') {
    sql += ' AND EXISTS (SELECT 1 FROM cliente c WHERE c.ID_cliente=m.ID_cliente AND c.ID_usuario=?)'
    params.push(req.usuario.ID_usuario)
  } else if (!['administrador', 'veterinario'].includes(req.usuario.Rol)) {
    return res.status(403).json({ error: 'Rol sin acceso al historial de vacunación.' })
  }
  sql += ' ORDER BY cv.Fecha_aplicacion DESC, cv.Proxima_dosis ASC'
  db.query(sql, params, (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

app.post('/api/vacunas', verifyToken, verifyClinicalStaff, cargarVeterinario, (req, res) => {
  const { ID_mascota, ID_servicio, Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Observaciones } = req.body
  const ID_veterinario = req.veterinario?.ID_veterinario || req.body.ID_veterinario
  const Estado = req.body.Estado || (Fecha_aplicacion ? 'Aplicada' : 'Programada')
  if (!ID_mascota || !ID_servicio || !Nombre_vacuna || !Lote || !ID_veterinario) {
    return res.status(400).json({ error: 'Mascota, servicio, vacuna, lote y profesional responsable son obligatorios.' })
  }
  if ((['aplicada', 'completada', 'completo'].includes(Estado.toLowerCase()) && !Fecha_aplicacion) || (['programada', 'pendiente'].includes(Estado.toLowerCase()) && Fecha_aplicacion)) {
    return res.status(400).json({ error: 'El estado y la fecha de aplicación no coinciden.' })
  }
  db.query(
    'INSERT INTO carnetvacunas (ID_mascota, ID_servicio, Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones) VALUES (?,?,?,?,?,?,?,?)',
    [ID_mascota, ID_servicio, Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones],
    async (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      const ID_carnetVacunas = result.insertId
      db.query('INSERT INTO veterinario_carnetvacunas (ID_veterinario, ID_carnetVacunas) VALUES (?,?)', [ID_veterinario, ID_carnetVacunas], linkError => {
        if (linkError) {
          db.query('DELETE FROM carnetvacunas WHERE ID_carnetVacunas=?', [ID_carnetVacunas], () => {})
          return res.status(500).json({ error: 'No se pudo guardar el profesional responsable.' })
        }
        db.query(
          `SELECT c.ID_usuario, m.Nombre AS Nombre_mascota FROM mascota m
           JOIN cliente c ON c.ID_cliente=m.ID_cliente WHERE m.ID_mascota=?`,
          [ID_mascota],
          (notifyError, rows) => {
            if (!notifyError && rows.length && Proxima_dosis) {
              const accion = Fecha_aplicacion ? 'aplicada' : 'programada'
              const msg = `Vacuna "${Nombre_vacuna}" ${accion} para ${rows[0].Nombre_mascota || 'tu mascota'}. Próxima dosis/refuerzo: ${Proxima_dosis}.`
              Promise.resolve(crearNotificacionAutomatica(rows[0].ID_usuario, msg, 'vacuna', 'Sistema')).catch(error => console.error(error.message))
            }
          }
        )
        return res.status(201).json({ ID_carnetVacunas, ...req.body, Estado, ID_veterinario })
      })
    }
  )
})

app.put('/api/vacunas/:id', verifyToken, verifyClinicalStaff, cargarVeterinario, authorizeVaccine, (req, res) => {
  const { Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones } = req.body
  db.query(
    'UPDATE carnetvacunas SET Nombre_vacuna=?, Lote=?, Fecha_aplicacion=?, Proxima_dosis=?, Estado=?, Observaciones=? WHERE ID_carnetVacunas=?',
    [Nombre_vacuna, Lote, Fecha_aplicacion, Proxima_dosis, Estado, Observaciones, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Vacuna actualizada' })
    }
  )
})

app.delete('/api/vacunas/:id', verifyToken, verifyClinicalStaff, cargarVeterinario, authorizeVaccine, (req, res) => {
  db.query('DELETE FROM carnetvacunas WHERE ID_carnetVacunas=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ message: 'Vacuna eliminada' })
  })
})

// =============================================================
// PLAN DE ALIMENTACION
// =============================================================
app.get('/api/alimentacion', verifyToken, cargarVeterinario, (req, res) => {
  let sql = `SELECT pa.*, m.Nombre AS Nombre_mascota
     FROM planalimentacion pa
     JOIN mascota m ON pa.ID_mascota = m.ID_mascota`
  const params = []
  if (req.usuario.Rol === 'veterinario') {
    sql += ` WHERE EXISTS (
      SELECT 1 FROM cita ci WHERE ci.ID_mascota = pa.ID_mascota
      AND ci.ID_veterinario = ?
    )`
    params.push(req.veterinario.ID_veterinario)
  }
  db.query(sql, params, (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

app.get('/api/alimentacion/mascota/:id_mascota', verifyToken, (req, res) => {
  db.query('SELECT * FROM planalimentacion WHERE ID_mascota=?', [req.params.id_mascota], (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json(results)
  })
})

app.post('/api/alimentacion', verifyToken, cargarVeterinario, verificarVetAtendioMascota, (req, res) => {
  const { ID_mascota, Tipo_dieta, Frecuencia, Alergias, Horario, Calorias, Suplementos, Comidas, Fecha_inicio, Fecha_fin, Observaciones, Diagnostico, Revision_nutricional } = req.body
  db.query(
    'INSERT INTO planalimentacion (ID_mascota, Tipo_dieta, Frecuencia, Alergias, Horario, Calorias, Suplementos, Comidas, Fecha_inicio, Fecha_fin, Observaciones, Diagnostico, Revision_nutricional) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [ID_mascota, Tipo_dieta, Frecuencia, Alergias, Horario, Calorias, Suplementos, Comidas, Fecha_inicio, Fecha_fin, Observaciones, Diagnostico, Revision_nutricional],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ ID_planAlimentacion: result.insertId, ...req.body })
    }
  )
})

app.put('/api/alimentacion/:id', verifyToken, cargarVeterinario, verificarVetAtendioMascota, (req, res) => {
  const { Tipo_dieta, Frecuencia, Alergias, Horario, Calorias, Suplementos, Comidas, Fecha_inicio, Fecha_fin, Observaciones, Diagnostico, Revision_nutricional } = req.body
  db.query(
    'UPDATE planalimentacion SET Tipo_dieta=?, Frecuencia=?, Alergias=?, Horario=?, Calorias=?, Suplementos=?, Comidas=?, Fecha_inicio=?, Fecha_fin=?, Observaciones=?, Diagnostico=?, Revision_nutricional=? WHERE ID_planAlimentacion=?',
    [Tipo_dieta, Frecuencia, Alergias, Horario, Calorias, Suplementos, Comidas, Fecha_inicio, Fecha_fin, Observaciones, Diagnostico, Revision_nutricional, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Plan actualizado' })
    }
  )
})

app.delete('/api/alimentacion/:id', verifyToken, verifyAdmin, (req, res) => {
  db.query('DELETE FROM planalimentacion WHERE ID_planAlimentacion=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ message: 'Plan eliminado' })
  })
})

// =============================================================
// NOTIFICACIONES
// =============================================================
app.get('/api/notificaciones', verifyToken, (req, res) => {
  db.query(
    `SELECT n.*, u.Nombre AS Nombre_usuario
     FROM notificacion n
     JOIN usuario u ON n.ID_usuario = u.ID_usuario
     ORDER BY n.Fecha_envio DESC`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

app.post('/api/notificaciones', verifyToken, async (req, res) => {
  const { ID_usuario, ID_sistemaCorreo, Mensaje, Tipo, Canal } = req.body
  db.query(
    'INSERT INTO notificacion (ID_usuario, ID_sistemaCorreo, Mensaje, Tipo, Canal, Fecha_envio) VALUES (?,?,?,?,?,NOW())',
    [ID_usuario, ID_sistemaCorreo, Mensaje, Tipo, Canal],
    async (err, result) => {
      if (err) return res.status(500).json({ error: err.message })
      const respuesta = { ID_notificacion: result.insertId, ...req.body, sms_enviado: false }
      if (Canal === 'SMS' && ID_usuario) {
        db.query('SELECT Telefono, Nombre FROM usuario WHERE ID_usuario = ?', [ID_usuario], async (errU, usuarios) => {
          if (!errU && usuarios.length > 0 && usuarios[0].Telefono) {
            const smsResultado = await enviarSMS(usuarios[0].Telefono, Mensaje)
            respuesta.sms_enviado = smsResultado.success
            if (!smsResultado.success) respuesta.sms_error = smsResultado.error
          }
          res.json(respuesta)
        })
      } else {
        res.json(respuesta)
      }
    }
  )
})

app.put('/api/notificaciones/:id', verifyToken, (req, res) => {
  const { Mensaje, Tipo, Canal } = req.body
  db.query(
    'UPDATE notificacion SET Mensaje=?, Tipo=?, Canal=? WHERE ID_notificacion=?',
    [Mensaje, Tipo, Canal, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Notificación actualizada', ID_notificacion: req.params.id })
    }
  )
})

app.delete('/api/notificaciones/:id', verifyToken, (req, res) => {
  db.query('DELETE FROM notificacion WHERE ID_notificacion=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ message: 'Notificacion eliminada' })
  })
})

app.get('/api/notificaciones/usuario/:idUsuario', verifyToken, (req, res) => {
  db.query(
    'SELECT * FROM notificacion WHERE ID_usuario = ? ORDER BY Fecha_envio DESC',
    [req.params.idUsuario],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

app.get('/api/notificaciones/usuario/:idUsuario/no-leidas', verifyToken, (req, res) => {
  db.query(
    'SELECT * FROM notificacion WHERE ID_usuario = ? AND Leida = 0 ORDER BY Fecha_envio DESC',
    [req.params.idUsuario],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

app.get('/api/notificaciones/:id', verifyToken, (req, res) => {
  db.query('SELECT * FROM notificacion WHERE ID_notificacion = ?', [req.params.id], (err, results) => {
    if (err) return res.status(500).json({ error: err.message })
    if (results.length === 0) return res.status(404).json({ error: 'Notificación no encontrada' })
    res.json(results[0])
  })
})

app.patch('/api/notificaciones/:id/marcar-como-leida', verifyToken, (req, res) => {
  db.query(
    'UPDATE notificacion SET Leida = 1, Fecha_lectura = NOW() WHERE ID_notificacion = ?',
    [req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json({ message: 'Notificación marcada como leída', ID_notificacion: req.params.id })
    }
  )
})

app.patch('/api/notificaciones/marcar-como-leidas/bulk', verifyToken, (req, res) => {
  const { ids } = req.body
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids debe ser un array no vacío' })
  const placeholders = ids.map(() => '?').join(',')
  db.query(`UPDATE notificacion SET Leida = 1, Fecha_lectura = NOW() WHERE ID_notificacion IN (${placeholders})`, ids, (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ actualizadas: ids.length })
  })
})

app.delete('/api/notificaciones/bulk', verifyToken, (req, res) => {
  const { ids } = req.body
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids debe ser un array no vacío' })
  const placeholders = ids.map(() => '?').join(',')
  db.query(`DELETE FROM notificacion WHERE ID_notificacion IN (${placeholders})`, ids, (err) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ eliminadas: ids.length })
  })
})

app.delete('/api/notificaciones/usuario/:idUsuario/todas', verifyToken, (req, res) => {
  db.query('DELETE FROM notificacion WHERE ID_usuario = ?', [req.params.idUsuario], (err, result) => {
    if (err) return res.status(500).json({ error: err.message })
    res.json({ eliminadas: result.affectedRows })
  })
})

app.get('/api/notificaciones/estadisticas', verifyToken, (req, res) => {
  db.query(
    `SELECT COUNT(*) as total,
     SUM(CASE WHEN Leida = 1 THEN 1 ELSE 0 END) as leidas,
     SUM(CASE WHEN Leida = 0 THEN 1 ELSE 0 END) as no_leidas
     FROM notificacion`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results[0])
    }
  )
})

app.get('/api/notificaciones/usuario/:idUsuario/estadisticas', verifyToken, (req, res) => {
  db.query(
    `SELECT COUNT(*) as total,
     SUM(CASE WHEN Leida = 1 THEN 1 ELSE 0 END) as leidas,
     SUM(CASE WHEN Leida = 0 THEN 1 ELSE 0 END) as no_leidas
     FROM notificacion WHERE ID_usuario = ?`,
    [req.params.idUsuario],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results[0])
    }
  )
})

// =============================================================
// ADMINISTRADOR
// =============================================================
app.get('/api/administradores', verifyToken, verifyAdmin, (req, res) => {
  db.query(
    `SELECT a.ID_administrador, a.Cargo, a.Area, a.Permisos, u.Nombre, u.Correo
     FROM administrador a JOIN usuario u ON a.ID_usuario = u.ID_usuario`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
})

// Solo un administrador ya autenticado puede crear otra cuenta con privilegios.
app.post('/api/administradores', verifyToken, verifyAdmin, async (req, res) => {
  const { Nombre, Correo, Usuario, Contrasena, Cargo, Area, Permisos } = req.body
  const nombreUsuario = typeof Usuario === 'string' ? Usuario.trim() : ''
  if (!Nombre || !Correo || !nombreUsuario || !Contrasena) {
    return res.status(400).json({ error: 'Nombre, correo, usuario y contraseña son obligatorios.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(Correo)) return res.status(400).json({ error: 'El correo no tiene un formato válido.' })
  if (String(Contrasena).length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' })
  try {
    const hash = await bcrypt.hash(Contrasena, SALT_ROUNDS)
    db.query('INSERT INTO usuario (Nombre, Correo, Nombre_usuario, Contrasena, Rol) VALUES (?,?,?,?,?)',
      [Nombre.trim(), Correo.trim().toLowerCase(), nombreUsuario, hash, 'administrador'],
      (userError, userResult) => {
        if (userError) return res.status(409).json({ error: 'Correo o nombre de usuario ya registrado.' })
        const ID_usuario = userResult.insertId
        db.query('INSERT INTO administrador (Cargo, Area, Permisos, ID_usuario) VALUES (?,?,?,?)',
          [Cargo || 'Administrador', Area || null, Permisos || 'Gestión del sistema', ID_usuario],
          (adminError, adminResult) => {
            if (adminError) {
              db.query('DELETE FROM usuario WHERE ID_usuario=?', [ID_usuario], () => {})
              return res.status(500).json({ error: 'No se pudo crear el perfil administrador.' })
            }
            return res.status(201).json({ ID_administrador: adminResult.insertId, ID_usuario, Nombre: Nombre.trim(), Correo: Correo.trim().toLowerCase(), Usuario: nombreUsuario, Rol: 'administrador', Cargo: Cargo || 'Administrador', Area: Area || null, Permisos: Permisos || 'Gestión del sistema' })
          }
        )
      }
    )
  } catch (error) {
    return res.status(500).json({ error: 'No se pudo proteger la contraseña del administrador.' })
  }
})

// =============================================================
// SMS TWILIO
// =============================================================
app.post('/api/sms/enviar', verifyToken, verifyAdmin, async (req, res) => {
  const { telefono, mensaje } = req.body
  if (!telefono || !mensaje) return res.status(400).json({ error: 'Se requieren telefono y mensaje' })
  const resultado = await enviarSMS(telefono, mensaje)
  if (resultado.success) {
    res.json({ message: 'SMS enviado exitosamente', sid: resultado.sid })
  } else {
    res.status(500).json({ error: 'Error enviando SMS: ' + resultado.error })
  }
})

app.post('/api/sms/confirmar-cita', verifyToken, verifyAdmin, async (req, res) => {
  const { ID_cita } = req.body
  if (!ID_cita) return res.status(400).json({ error: 'ID_cita requerido' })
  db.query(
    `SELECT ci.Fecha, ci.Hora, m.Nombre AS Nombre_mascota,
            u.Nombre AS Nombre_cliente, u.Telefono,
            s.Nombre AS Nombre_servicio, uv.Nombre AS Nombre_veterinario
     FROM cita ci
     JOIN mascota m ON ci.ID_mascota = m.ID_mascota
     JOIN cliente c ON ci.ID_cliente = c.ID_cliente
     JOIN usuario u ON c.ID_usuario = u.ID_usuario
     JOIN servicio s ON ci.ID_servicio = s.ID_servicio
     JOIN veterinario v ON ci.ID_veterinario = v.ID_veterinario
     JOIN usuario uv ON v.ID_usuario = uv.ID_usuario
     WHERE ci.ID_cita = ?`,
    [ID_cita],
    async (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      if (results.length === 0) return res.status(404).json({ error: 'Cita no encontrada' })
      const cita = results[0]
      if (!cita.Telefono) return res.status(400).json({ error: 'El cliente no tiene telefono registrado' })
      const mensaje =
        `PetCard: Hola ${cita.Nombre_cliente}! Su cita para ${cita.Nombre_mascota} ` +
        `ha sido confirmada. Servicio: ${cita.Nombre_servicio}. ` +
        `Fecha: ${new Date(cita.Fecha).toLocaleDateString('es-CO')} a las ${cita.Hora}. ` +
        `Veterinario: ${cita.Nombre_veterinario}.`
      const resultado = await enviarSMS(cita.Telefono, mensaje)
      if (resultado.success) {
        res.json({ message: 'SMS de confirmacion enviado', sid: resultado.sid })
      } else {
        res.status(500).json({ error: 'Error enviando SMS: ' + resultado.error })
      }
    }
  )
})

app.post('/api/sms/recordatorio-vacuna', verifyToken, verifyAdmin, async (req, res) => {
  const { ID_carnetVacunas } = req.body
  if (!ID_carnetVacunas) return res.status(400).json({ error: 'ID_carnetVacunas requerido' })
  db.query(
    `SELECT cv.Nombre_vacuna, cv.Proxima_dosis,
            m.Nombre AS Nombre_mascota,
            u.Nombre AS Nombre_cliente, u.Telefono
     FROM carnetvacunas cv
     JOIN mascota m ON cv.ID_mascota = m.ID_mascota
     JOIN cliente c ON m.ID_cliente = c.ID_cliente
     JOIN usuario u ON c.ID_usuario = u.ID_usuario
     WHERE cv.ID_carnetVacunas = ?`,
    [ID_carnetVacunas],
    async (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      if (results.length === 0) return res.status(404).json({ error: 'Vacuna no encontrada' })
      const vacuna = results[0]
      if (!vacuna.Telefono) return res.status(400).json({ error: 'El cliente no tiene telefono registrado' })
      const mensaje =
        `PetCard: Hola ${vacuna.Nombre_cliente}! Recordatorio: ` +
        `${vacuna.Nombre_mascota} tiene pendiente la vacuna "${vacuna.Nombre_vacuna}". ` +
        `Proxima dosis: ${new Date(vacuna.Proxima_dosis).toLocaleDateString('es-CO')}. ` +
        `No olvides agendar tu cita!`
      const resultado = await enviarSMS(vacuna.Telefono, mensaje)
      if (resultado.success) {
        res.json({ message: 'Recordatorio SMS enviado', sid: resultado.sid })
      } else {
        res.status(500).json({ error: 'Error enviando SMS: ' + resultado.error })
      }
    }
  )
})

// =============================================================
// INICIAR SERVIDOR
// =============================================================
const PORT = process.env.PORT || 3001
const NODE_ENV = process.env.NODE_ENV || 'development'

if (NODE_ENV === 'production') {
  app.listen(PORT, () => {
    console.log(`Servidor backend corriendo en el puerto ${PORT} (HTTP interno)`)
    console.log('IMPORTANTE: verifica que el proxy/hosting este sirviendo HTTPS hacia afuera.')
  })
} else {
  const keyPath = process.env.SSL_KEY_PATH || './certs/cert.key'
  const certPath = process.env.SSL_CERT_PATH || './certs/cert.crt'

  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    console.error('No se encontraron los certificados SSL de desarrollo.')
    console.error(`Se esperaban en: ${keyPath} y ${certPath}`)
    console.error('Generalos corriendo: npm run certs')
    process.exit(1)
  }

  const sslOptions = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath)
  }

  https.createServer(sslOptions, app).listen(PORT, () => {
    console.log(`🔒 Servidor HTTPS de desarrollo corriendo en https://localhost:${PORT}`)
    console.log('✓ Listo para recibir peticiones en https://localhost:' + PORT + '/api/usuarios')
  })
}
