// VALIDACIONES DE PLANES DE ALIMENTACION
const CALORIAS_MAX = 10000
const MAX_TEXTO = 100

const vacio = (v) => v === undefined || v === null || v === ''

function idValido(v) {
  if (typeof v !== 'number' && typeof v !== 'string') return false
  const n = Number(v)
  return Number.isInteger(n) && n > 0
}

// Acepta "YYYY-MM-DD" o una fecha ISO con hora ("YYYY-MM-DDTHH:MM:SS.sssZ") y comprueba que el dia exista
function fechaValida(v) {
  if (typeof v !== 'string') return false
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/)
  if (!m) return false
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(anio, mes - 1, dia))
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
}

const soloFecha = (v) => String(v).slice(0, 10)

// Devuelve el primer error o null. Al crear (crear: true) la mascota y el servicio son obligatorios.
function validarPlanAlimentacion(body = {}, { crear = false } = {}) {
  if (crear && (!idValido(body.ID_mascota) || !idValido(body.ID_servicio))) {
    return 'La mascota y el servicio son obligatorios.'
  }

  const textos = [['Tipo_dieta', 'tipo de dieta'], ['Frecuencia', 'frecuencia'], ['Horario', 'horario']]
  for (const [campo, etiqueta] of textos) {
    const v = body[campo]
    if (!vacio(v) && String(v).length > MAX_TEXTO) {
      return `El ${etiqueta} no puede superar los ${MAX_TEXTO} caracteres.`
    }
  }

  if (!vacio(body.Calorias)) {
    const n = typeof body.Calorias === 'number' || typeof body.Calorias === 'string' ? Number(body.Calorias) : NaN
    if (!Number.isInteger(n) || n < 1 || n > CALORIAS_MAX) {
      return `Las calorías deben ser un número entero entre 1 y ${CALORIAS_MAX}.`
    }
  }

  const { Fecha_inicio: ini, Fecha_fin: fin } = body
  if (!vacio(ini) && !fechaValida(ini)) return 'La fecha de inicio no es válida.'
  if (!vacio(fin) && !fechaValida(fin)) return 'La fecha de fin no es válida.'
  if (!vacio(ini) && !vacio(fin) && soloFecha(fin) < soloFecha(ini)) {
    return 'La fecha de fin no puede ser anterior a la de inicio.'
  }
  return null
}

// Convierte los vacios en null y las calorias en numero (para guardar en la BD)
function normalizarPlanAlimentacion(body = {}) {
  return {
    Calorias: vacio(body.Calorias) ? null : Number(body.Calorias),
    Fecha_inicio: vacio(body.Fecha_inicio) ? null : body.Fecha_inicio,
    Fecha_fin: vacio(body.Fecha_fin) ? null : body.Fecha_fin
  }
}

module.exports = { validarPlanAlimentacion, normalizarPlanAlimentacion, CALORIAS_MAX }
