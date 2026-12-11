import { config } from '@vue/test-utils'
import { createRouter, createWebHistory } from 'vue-router'

const vacio = { template: '<div></div>' }

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: vacio },
    { path: '/inicio', component: vacio },
    { path: '/servicios', component: vacio },
    { path: '/citas', component: vacio },
    { path: '/alimentacion', component: vacio },
    { path: '/carnet', component: vacio },
    { path: '/mis-mascotas', component: vacio },
    { path: '/notificaciones', component: vacio },
    { path: '/perfil', component: vacio },
    // Cualquier otra ruta: evita avisos futuros
    { path: '/:pathMatch(.*)*', component: vacio }
  ]
})

config.global.plugins = [router]