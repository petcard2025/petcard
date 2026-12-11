import { shallowMount } from '@vue/test-utils'
import Carnet from '@/components/usuario/carnet.vue'

describe('Frontend - RF-18: Carnet de Vacunas', () => {
  it('CP-01: Debería tener el botón para descargar el PDF del carnet', () => {
    const wrapper = shallowMount(Carnet)
    const botones = wrapper.findAll('button')
    const tieneBotonPDF = botones.some(btn => 
      btn.text().toLowerCase().includes('descargar')
    );
    expect(tieneBotonPDF).toBe(true)
  })
})