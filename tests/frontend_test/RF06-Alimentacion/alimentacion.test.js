import { mount } from '@vue/test-utils'
import Alimentacion from '@/components/usuario/alimentacion.vue'

describe('Frontend - RF-06: Módulo de Alimentación', () => {
  
  beforeEach(() => {
    // Simulamos que hay un usuario logueado para que el componente muestre el formulario
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ Nombre: 'Laura', Rol: 'Cliente' }))
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('CP-01: Debería renderizar el selector de mascotas', () => {
    // Usamos mount en lugar de shallowMount para que renderice todo el HTML
    const wrapper = mount(Alimentacion)
    
    // Verifica que exista la etiqueta select
    expect(wrapper.find('select').exists()).toBe(true)
  })

  // CP-02 queda pendiente: en la versión actual de alimentacion.vue ya no existe el botón
  // "Marcar Comida Completada" (se quitó del diseño), así que no hay nada que probar.
  it.todo('CP-02: Debería tener el botón para marcar comida completada (el botón ya no existe en esta versión)')
})