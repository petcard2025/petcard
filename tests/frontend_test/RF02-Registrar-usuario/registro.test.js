import { shallowMount } from '@vue/test-utils'
import RegistroUsuario from '@/components/usuario/registro-usuario.vue' 

describe('Frontend - RF-02: Registro de Usuario', () => {
  it('CP-01: Debería renderizar los campos obligatorios del formulario', () => {
    const wrapper = shallowMount(RegistroUsuario)
    // El correo ahora es type="text" con inputmode="email" (para las sugerencias de dominio)
    expect(wrapper.find('input[type="email"], input[inputmode="email"]').exists()).toBe(true)
    expect(wrapper.find('input[type="password"]').exists()).toBe(true)
  })

  it('CP-02: Debería mostrar mensajes de error si se envía vacío', async () => {
    const wrapper = shallowMount(RegistroUsuario)
    await wrapper.vm.handleRegistro()
    expect(wrapper.vm.errors.nombre).toBe('El nombre es obligatorio.')
  })
})