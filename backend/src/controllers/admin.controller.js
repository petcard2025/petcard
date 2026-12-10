// CONTROLADOR DE ADMINISTRADORES - Lista de administradores
const db = require('../config/database')
const bcrypt = require('bcrypt')

const SALT_ROUNDS = 10

// REGISTRAR ADMINISTRADOR - La ruta queda protegida por verifyAdmin.
async function createAdmin(req, res) {
  const { Nombre, Correo, Usuario, Contrasena, Cargo, Area, Permisos } = req.body
  const nombreUsuario = typeof Usuario === 'string' ? Usuario.trim() : ''
  if (!Nombre || !Correo || !nombreUsuario || !Contrasena) {
    return res.status(400).json({ error: 'Nombre, correo, usuario y contraseña son obligatorios.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(Correo)) {
    return res.status(400).json({ error: 'El correo no tiene un formato válido.' })
  }
  if (String(Contrasena).length < 8) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' })
  }
  try {
    const hashedPassword = await bcrypt.hash(Contrasena, SALT_ROUNDS)
    db.query(
      'INSERT INTO usuario (Nombre, Correo, Nombre_usuario, Contrasena, Rol) VALUES (?,?,?,?,?)',
      [Nombre.trim(), Correo.trim().toLowerCase(), nombreUsuario, hashedPassword, 'administrador'],
      (userError, userResult) => {
        if (userError) return res.status(409).json({ error: 'No se pudo registrar el usuario. Verifica que correo y usuario no estén registrados.' })
        const ID_usuario = userResult.insertId
        db.query(
          'INSERT INTO administrador (Cargo, Area, Permisos, ID_usuario) VALUES (?,?,?,?)',
          [Cargo || 'Administrador', Area || null, Permisos || 'Gestión del sistema', ID_usuario],
          (adminError, adminResult) => {
            if (adminError) {
              // Revierte la cuenta base para no dejar un usuario sin perfil administrador.
              db.query('DELETE FROM usuario WHERE ID_usuario=?', [ID_usuario], () => {})
              return res.status(500).json({ error: 'No se pudo crear el perfil administrador.' })
            }
            return res.status(201).json({
              ID_administrador: adminResult.insertId,
              ID_usuario,
              Nombre: Nombre.trim(),
              Correo: Correo.trim().toLowerCase(),
              Usuario: nombreUsuario,
              Rol: 'administrador',
              Cargo: Cargo || 'Administrador',
              Area: Area || null,
              Permisos: Permisos || 'Gestión del sistema'
            })
          }
        )
      }
    )
  } catch (error) {
    return res.status(500).json({ error: 'No se pudo proteger la contraseña del administrador.' })
  }
}

// OBTENER TODOS LOS ADMINISTRADORES - Con sus datos de usuario
async function getAdmins(req, res) {
  db.query(
    `SELECT a.ID_administrador, a.Cargo, a.Area, a.Permisos, u.Nombre, u.Correo
     FROM administrador a JOIN usuario u ON a.ID_usuario = u.ID_usuario`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message })
      res.json(results)
    }
  )
}

module.exports = { getAdmins, createAdmin }
