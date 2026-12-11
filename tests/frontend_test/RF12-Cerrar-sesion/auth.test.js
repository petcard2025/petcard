import { shallowMount } from '@vue/test-utils'
import Perfil from '@/components/usuario/perfil.vue'

describe('Frontend - RF-12: Cierre de Sesión', () => {
  beforeEach(() => {
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ Nombre: 'Test', Rol: 'Cliente' }))
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('CP-01: Debería existir el botón de Cerrar Sesión', () => {
    const wrapper = shallowMount(Perfil)
    const botones = wrapper.findAll('button')
    const tieneBotonSalir = botones.some(btn => 
      btn.text().toLowerCase().includes('cerrar sesión')
    );
    expect(tieneBotonSalir).toBe(true)
  })

  it('CP-02: Al hacer clic en Cerrar Sesión, debería borrar el token', async () => {
    const wrapper = shallowMount(Perfil)
    
    const botonSalir = wrapper.findAll('button').find(btn => 
      btn.text().toLowerCase().includes('cerrar sesión')
    );
    
    if (botonSalir) {
      await botonSalir.trigger('click');
    }

    expect(localStorage.getItem('petcard_token')).toBeNull();
  })
})