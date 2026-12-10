// Configuración de las pruebas del frontend (las pruebas viven fuera de frontend/, en ../pruebas/frontend).
// Alias:  @frontend/... -> frontend/src     @pruebas/... -> pruebas/frontend
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = path.dirname(fileURLToPath(import.meta.url))
const pruebas = path.resolve(frontend, '../pruebas/frontend')

// Los archivos de ../pruebas no están dentro de frontend/, así que no "ven" su node_modules.
// Este plugin resuelve vue, vitest, @vue/test-utils... como si el import estuviera dentro de frontend/.
const resolverDesdeFrontend = {
  name: 'resolver-desde-frontend',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (!importer || !path.resolve(importer).startsWith(pruebas)) return null
    if (source.startsWith('.') || source.startsWith('\0') || path.isAbsolute(source)) return null
    if (source.startsWith('@frontend') || source.startsWith('@pruebas')) return null
    return this.resolve(source, path.join(frontend, 'package.json'), { ...options, skipSelf: true })
  }
}

export default defineConfig({
  plugins: [resolverDesdeFrontend, vue()],
  resolve: { alias: { '@frontend': path.join(frontend, 'src'), '@pruebas': pruebas } },
  server: { fs: { allow: [frontend, pruebas] } },
  test: {
    environment: 'jsdom',
    globals: true,
    dir: pruebas,
    include: ['**/*.test.js'],
    setupFiles: [path.join(pruebas, 'setup.js')],
    clearMocks: true,
    testTimeout: 20000   // la primera carga del router (rutas con import dinámico) puede tardar en equipos lentos
  }
})
