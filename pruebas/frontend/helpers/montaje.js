// Ayudas para las pruebas del frontend (rutas, sesión de cada rol, fetch simulado y montaje de componentes).
import { vi, test } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { h } from 'vue'

export { flushPromises }

// BRECHA = comportamiento que el documento de requerimientos (ERS) pide y el frontend aún no cumple.
// Mientras no se corrija, la prueba usa test.fails (pasa). Cuando se corrija, "falla" y avisa que ya se puede
// convertir en una prueba normal. Con VER_BRECHAS=1 se ejecutan como pruebas normales para ver el detalle.
export const brecha = (nombre, fn) =>
  process.env.VER_BRECHAS ? test('BRECHA · ' + nombre, fn) : test.fails('BRECHA · ' + nombre, fn)

// ---------- Sesión ----------
const USUARIOS = {
  cliente: { ID_usuario: 9, Nombre: 'Ana López', Correo: 'ana@gmail.com', Rol: 'cliente' },
  veterinario: { ID_usuario: 7, Nombre: 'Dr. Pérez', Correo: 'vet@petcard.com', Rol: 'veterinario', ID_veterinario: 5 },
  administrador: { ID_usuario: 1, Nombre: 'Laura Gómez', Correo: 'admin@petcard.com', Rol: 'administrador' }
}
export const usuarioDe = (rol) => ({ ...USUARIOS[rol] })

// Token JWT sin firma real (el frontend solo lee el payload)
export function tokenFalso(payload = {}, venceEnSegundos = 8 * 3600) {
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  const exp = Math.floor(Date.now() / 1000) + venceEnSegundos
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ exp, ...payload })}.firma`
}

export function iniciarSesionComo(rol) {
  const usuario = usuarioDe(rol)
  localStorage.setItem('petcard_token', tokenFalso({ ID_usuario: usuario.ID_usuario, Rol: usuario.Rol }))
  localStorage.setItem('petcard_usuario_actual', JSON.stringify(usuario))
  return usuario
}

// ---------- fetch simulado ----------
// rutas: { 'GET /citas': datos | (url, opciones) => datos | { status, body } }
// Devuelve el mock para revisar las llamadas: llamadas(mock, 'PATCH', '/citas/10')
export function simularFetch(rutas = {}) {
  const mock = vi.fn(async (url, opciones = {}) => {
    const metodo = (opciones.method || 'GET').toUpperCase()
    const ruta = String(url).replace(/^https?:\/\/[^/]+\/api/, '')
    const clave = Object.keys(rutas).find(k => {
      const [m, patron] = k.split(' ')
      return m === metodo && (ruta === patron || ruta.startsWith(patron + '?'))
    })
    let respuesta = clave ? rutas[clave] : { status: 404, body: { error: 'ruta no simulada: ' + metodo + ' ' + ruta } }
    if (typeof respuesta === 'function') respuesta = await respuesta(ruta, opciones)
    const { status = 200, body = respuesta } = respuesta && respuesta.__respuesta ? respuesta : { body: respuesta }
    return { ok: status < 400, status, statusText: String(status), json: async () => body }
  })
  vi.stubGlobal('fetch', mock)
  return mock
}
export const responder = (status, body) => ({ __respuesta: true, status, body })

export const llamadas = (mock, metodo, ruta) =>
  mock.mock.calls.filter(([url, op = {}]) =>
    (op.method || 'GET').toUpperCase() === metodo && String(url).replace(/^https?:\/\/[^/]+\/api/, '').startsWith(ruta))
export const cuerpoDe = (llamada) => JSON.parse(llamada[1].body)

// ---------- Montaje ----------
export function crearRouterDePrueba() {
  const vacio = { template: '<div />' }
  const rutas = ['/', '/inicio', '/login-usuario', '/login-admin', '/registro-usuario', '/registro-admin',
    '/admin-inicio', '/veterinario-inicio', '/veterinario-citas', '/citas', '/perfil', '/mis-mascotas']
    .map(path => ({ path, component: vacio }))
  return createRouter({ history: createMemoryHistory(), routes: rutas })
}

export async function montar(componente, { rol, props = {}, stubs = {}, attachTo } = {}) {
  if (rol) iniciarSesionComo(rol)
  const router = crearRouterDePrueba()
  router.push('/')
  await router.isReady()
  const envoltura = mount(componente, {
    props,
    attachTo,
    global: {
      plugins: [router],
      stubs: {
        AppFooter: true,
        // AdminLayout falso: dibuja TODOS sus slots (contenido y acciones del encabezado) sin menú ni navegación
        AdminLayout: { render() { return h('div', { class: 'admin-layout-prueba' }, Object.values(this.$slots).map(s => s())) } },
        ...stubs
      }
    }
  })
  await flushPromises()
  return { envoltura, router }
}
