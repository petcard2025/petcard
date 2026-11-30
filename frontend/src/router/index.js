import { createRouter, createWebHistory } from 'vue-router'

// Cada vista se descarga solo cuando el usuario entra a ella (carga perezosa).
// Asi la primera visita no baja el codigo del panel de administrador ni del veterinario.
const Inicio = () => import('../components/shared/inicio.vue')
const Servicios = () => import('../components/shared/servicios.vue')
const Citas = () => import('../components/usuario/citas.vue')
const Carnet = () => import('../components/usuario/carnet.vue')
const Alimentacion = () => import('../components/usuario/alimentacion.vue')
const Notificaciones = () => import('../components/usuario/notificaciones.vue')
const Perfil = () => import('../components/usuario/perfil.vue')
const AdminInicio = () => import('../components/admin/admin-inicio.vue')
const AdminCitas = () => import('../components/admin/admin-citas.vue')
const AdminCarnet = () => import('../components/admin/admin-carnet.vue')
const AdminAlimentacion = () => import('../components/admin/admin-alimentacion.vue')
const AdminNotificaciones = () => import('../components/admin/admin-notificaciones.vue')
const AdminServicios = () => import('../components/admin/admin-servicios.vue')
const AdminPerfil = () => import('../components/admin/admin-perfil.vue')
const AdminUsuarios = () => import('../components/admin/admin-usuarios.vue')
const AdminMascotas = () => import('../components/admin/admin-mascotas.vue')
const MisMascotas = () => import('../components/usuario/mis-mascotas.vue')
const LoginUsuario = () => import('../components/usuario/login-usuario.vue')
const LoginAdmin = () => import('../components/admin/login-admin.vue')
const RegistroUsuario = () => import('../components/usuario/registro-usuario.vue')
const RegistroAdmin = () => import('../components/admin/registro-admin.vue')
const TestAPI = () => import('../components/shared/test-api.vue')
// ── Vistas del veterinario ────────────────────────────────
const VeterinarioInicio = () => import('../components/veterinario/veterinario-inicio.vue')
const VeterinarioCitas = () => import('../components/veterinario/veterinario-citas.vue')
const VeterinarioAlimentacion = () => import('../components/veterinario/veterinario-alimentacion.vue')

const routes = [
  // ── Rutas públicas ──────────────────────────────────────
  { path: '/',                 component: Inicio },
  { path: '/inicio',           component: Inicio },
  { path: '/servicios',        component: Servicios },
  { path: '/login-usuario',    component: LoginUsuario },
  { path: '/login-admin',      component: LoginAdmin },
  { path: '/registro-usuario', component: RegistroUsuario },
  { path: '/registro-admin',   component: RegistroAdmin },
  { path: '/test-api',         component: TestAPI },

  // ── Rutas privadas de usuario ────────────────────────────
  { path: '/citas',          component: Citas,          meta: { requiresAuth: true } },
  { path: '/carnet',         component: Carnet,         meta: { requiresAuth: true } },
  { path: '/alimentacion',   component: Alimentacion,   meta: { requiresAuth: true } },
  { path: '/notificaciones', component: Notificaciones, meta: { requiresAuth: true } },
  { path: '/perfil',         component: Perfil,         meta: { requiresAuth: true } },
  { path: '/mis-mascotas',   component: MisMascotas,    meta: { requiresAuth: true } },

  // ── Rutas privadas de administrador ─────────────────────
  { path: '/admin',                component: AdminInicio,         meta: { requiresAdmin: true } },
  { path: '/admin-inicio',         component: AdminInicio,         meta: { requiresAdmin: true } },
  { path: '/admin-citas',          component: AdminCitas,          meta: { requiresAdmin: true } },
  { path: '/admin-carnet',         component: AdminCarnet,         meta: { requiresAdmin: true } },
  { path: '/admin-alimentacion',   component: AdminAlimentacion,   meta: { requiresAdmin: true } },
  { path: '/admin-notificaciones', component: AdminNotificaciones, meta: { requiresAdmin: true } },
  { path: '/admin-servicios',      component: AdminServicios,      meta: { requiresAdmin: true } },
  { path: '/admin-perfil',         component: AdminPerfil,         meta: { requiresAdmin: true } },
  { path: '/admin-usuarios',       component: AdminUsuarios,       meta: { requiresAdmin: true } },
  { path: '/admin-mascotas',       component: AdminMascotas,       meta: { requiresAdmin: true } },

  // ── Rutas privadas de veterinario ────────────────────────
  { path: '/veterinario-inicio', component: VeterinarioInicio, meta: { requiresVet: true } },
  { path: '/veterinario-citas',  component: VeterinarioCitas,  meta: { requiresVet: true } },
  { path: '/veterinario-alimentacion', component: VeterinarioAlimentacion, meta: { requiresVet: true } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

// ── Guard global de navegación ───────────────────────────
router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('petcard_token')
  let usuario = null
  try {
    const raw = localStorage.getItem('petcard_usuario_actual')
    if (raw) usuario = JSON.parse(raw)
  } catch {
    usuario = null
  }

  const estaLogueado = !!(token || usuario)
  const rolUsuario = usuario?.Rol?.toLowerCase()
  const esAdmin = rolUsuario === 'administrador' || rolUsuario === 'admin'
  const esVeterinario = rolUsuario === 'veterinario'

  if (to.meta.requiresAdmin) {
    if (!estaLogueado) return next('/login-admin')
    if (!esAdmin) return next('/inicio')
  } else if (to.meta.requiresVet) {
    if (!estaLogueado) return next('/login-admin')
    if (!esVeterinario && !esAdmin) return next('/inicio')
  } else if (to.meta.requiresAuth) {
    if (!estaLogueado) return next('/login-usuario')
  }

  next()
})

// Si se publica una version nueva mientras alguien tiene la pagina abierta, los archivos de las vistas
// cambian de nombre y la descarga falla. En ese caso se recarga la pagina para tomar la version nueva.
router.onError((error, to) => {
  const mensaje = String(error?.message || '')
  if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(mensaje)) {
    window.location.assign(to?.fullPath || '/')
  }
})

export default router