// VERIFICACION DE TOKEN Y ROLES
const jwt = require('jsonwebtoken')
const JWT_SECRET = process.env.JWT_SECRET

// VERIFICAR TOKEN - Protege rutas que requieren autenticacion
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization']
  const token = authHeader && authHeader.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'Acceso denegado. Token no proporcionado.' })
  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    req.usuario = decoded
    next()
  } catch (error) {
    return res.status(403).json({ error: 'Token invalido o expirado.' })
  }
}

// VERIFICAR ADMINISTRADOR - Solo admins pueden pasar
function verifyAdmin(req, res, next) {
  if (!req.usuario || req.usuario.Rol !== 'administrador') {
    return res.status(403).json({ error: 'Acceso denegado. Se requieren permisos de administrador.' })
  }
  next()
}

// Los registros clínicos solo pueden ser modificados por personal veterinario
// o administrativo. El rol cliente conserva acceso de consulta a su historial.
function verifyClinicalStaff(req, res, next) {
  if (!req.usuario || !['administrador', 'veterinario'].includes(req.usuario.Rol)) {
    return res.status(403).json({ error: 'Solo un veterinario o administrador puede gestionar este registro.' })
  }
  next()
}

module.exports = { verifyToken, verifyAdmin, verifyClinicalStaff }
