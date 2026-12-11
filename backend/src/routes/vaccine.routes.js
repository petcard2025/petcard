// RUTAS DE VACUNAS - Gestion de carnet de vacunas
const express = require('express')
const router = express.Router()
const { verifyToken, verifyClinicalStaff } = require('../middlewares/auth')
const { cargarVeterinario } = require('../middlewares/vet-middleware')
const vaccineController = require('../controllers/vaccine.controller')

// Obtener todas las vacunas
router.get('/', verifyToken, verifyClinicalStaff, vaccineController.getVaccines)

// Obtener vacunas de una mascota
router.get('/mascota/:id_mascota', verifyToken, vaccineController.getVaccinesByPet)

// Registrar vacuna
router.post('/', verifyToken, verifyClinicalStaff, cargarVeterinario, vaccineController.createVaccine)

// Actualizar vacuna
router.put('/:id', verifyToken, verifyClinicalStaff, cargarVeterinario, vaccineController.authorizeVaccine, vaccineController.updateVaccine)

// Eliminar vacuna
router.delete('/:id', verifyToken, verifyClinicalStaff, cargarVeterinario, vaccineController.authorizeVaccine, vaccineController.deleteVaccine)

module.exports = router
