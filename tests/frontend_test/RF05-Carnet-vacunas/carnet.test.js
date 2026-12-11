// Pruebas de frontend de Diego - RF05: Carnet digital de vacunas (vista del cliente)
import { mount, flushPromises } from '@vue/test-utils'
import Carnet from '@/components/usuario/carnet.vue'
import { clientesAPI, mascotasAPI, vacunasAPI, citasAPI } from '@/api'

const VACUNAS = [
  { ID_carnetVacunas: 31, ID_mascota: 2, Nombre_vacuna: 'Rabia', Lote: 'R-2026', Fecha_aplicacion: '2026-03-10', Proxima_dosis: '2027-03-10', Estado: 'Aplicada', Nombre_profesional: 'Dra. Ana' },
  { ID_carnetVacunas: 32, ID_mascota: 2, Nombre_vacuna: 'Triple felina', Lote: 'T-1', Fecha_aplicacion: null, Proxima_dosis: '2027-01-10', Estado: 'Programada' }
]

const montar = async () => {
  const wrapper = mount(Carnet, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

describe('Frontend - RF-05: Carnet digital de vacunas', () => {
  beforeEach(() => {
    localStorage.setItem('petcard_token', 'token_prueba')
    localStorage.setItem('petcard_usuario_actual', JSON.stringify({ ID_usuario: 5, Nombre: 'Diego', Rol: 'cliente' }))
    jest.spyOn(clientesAPI, 'obtenerPorUsuario').mockResolvedValue([{ ID_cliente: 1 }])
    jest.spyOn(mascotasAPI, 'obtenerPorCliente').mockResolvedValue([{ ID_mascota: 2, Nombre: 'Luna', Especie: 'Gato' }])
    jest.spyOn(vacunasAPI, 'obtenerPorMascota').mockResolvedValue(VACUNAS)
    jest.spyOn(citasAPI, 'obtener').mockResolvedValue([])
  })

  afterEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
  })

  it('CP-01: Debería consultar el carnet de la mascota seleccionada', async () => {
    await montar()
    expect(vacunasAPI.obtenerPorMascota).toHaveBeenCalledWith(2)
  })

  it('CP-02: Debería mostrar el historial con la vacuna y su lote', async () => {
    const wrapper = await montar()
    const texto = wrapper.text()
    expect(texto).toContain('Rabia')
    expect(texto).toContain('Triple felina')
    expect(texto).toContain('R-2026')
  })

  it('CP-03: Debería distinguir una vacuna aplicada de una pendiente/programada', async () => {
    const wrapper = await montar()
    const iconos = wrapper.findAll('.carnet-table .status-icon').map(i => i.text())
    expect(iconos).toEqual(['✓', '⚠'])
  })

  it('CP-04: Debería mostrar un mensaje si la mascota no tiene vacunas', async () => {
    vacunasAPI.obtenerPorMascota.mockResolvedValue([])
    const wrapper = await montar()
    expect(wrapper.text()).toContain('Sin vacunas registradas todavía.')
  })

  it('CP-05: Sin sesión no debería cargar el carnet', async () => {
    localStorage.clear()
    await montar()
    expect(vacunasAPI.obtenerPorMascota).not.toHaveBeenCalled()
  })
})
