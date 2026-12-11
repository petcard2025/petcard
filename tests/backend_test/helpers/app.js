const express = require('express')
const routes = require('../../../backend/src/routes')

const app = express()
app.use(express.json())
app.use('/api', routes)

module.exports = app