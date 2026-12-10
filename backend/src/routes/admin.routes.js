// RUTAS DE ADMINISTRADORES
const express = require('express')
const router = express.Router()
const { verifyToken, verifyAdmin } = require('../middlewares/auth')
const adminController = require('../controllers/admin.controller')

// Obtener todos los administradores
router.get('/', verifyToken, verifyAdmin, adminController.getAdmins)

// Solo un administrador existente puede crear cuentas con privilegios elevados.
router.post('/', verifyToken, verifyAdmin, adminController.createAdmin)

module.exports = router
