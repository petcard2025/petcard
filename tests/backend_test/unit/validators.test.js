const { normalizarTelefono, validarMascota, camposInvalidosCita } = require('../../../backend/src/utils/validators')

describe('normalizarTelefono', () => {
  test.each([
    ['3001234567', '+573001234567'],
    ['300 123 4567', '+573001234567'],
    ['573001234567', '+573001234567'],
    ['03001234567', '+573001234567'],
    ['+573001234567', '+573001234567'],
    ['+14155550123', '+14155550123'],
    ['12345', '+5712345']
  ])('%s -> %s', (entrada, esperado) => {
    expect(normalizarTelefono(entrada)).toBe(esperado)
  })
})

describe('validarMascota', () => {
  const valida = { Nombre: 'Firulais', Sexo: 'Macho', Peso: 12 }

  test('acepta una mascota válida', () => {
    expect(validarMascota(valida)).toBeNull()
  })
  test('rechaza nombre con números', () => {
    expect(validarMascota({ ...valida, Nombre: 'Rex123' })).toMatch(/solo puede tener letras/)
  })
  test('rechaza sexo inválido', () => {
    expect(validarMascota({ ...valida, Sexo: 'Otro' })).toMatch(/Macho o Hembra/)
  })
  test('rechaza peso mayor a 90 kg', () => {
    expect(validarMascota({ ...valida, Peso: 95 })).toMatch(/90 kg/)
  })
  test('acepta peso vacío', () => {
    expect(validarMascota({ ...valida, Peso: '' })).toBeNull()
  })
})

describe('camposInvalidosCita', () => {
  test('acepta solo campos permitidos (Estado y Observaciones)', () => {
    expect(camposInvalidosCita({ Estado: 'Cancelada', Observaciones: 'Ok' })).toEqual([])
  })
  test('devuelve los campos no permitidos', () => {
    expect(camposInvalidosCita({ Estado: 'x', ID_veterinario: 1, Google_Event_ID: 'y' }))
      .toEqual(['ID_veterinario', 'Google_Event_ID'])
  })
  test('rechaza nombres de columna con SQL', () => {
    expect(camposInvalidosCita({ "Estado='x' --": 1 })).toHaveLength(1)
  })
  test('rechaza también Fecha y Hora (para reprogramar se usa PUT)', () => {
    expect(camposInvalidosCita({ Fecha: '2026-12-01', Hora: '10:00' })).toEqual(['Fecha', 'Hora'])
  })
  test('un body vacío o indefinido no tiene campos inválidos', () => {
    expect(camposInvalidosCita({})).toEqual([])
    expect(camposInvalidosCita(undefined)).toEqual([])
  })
})
