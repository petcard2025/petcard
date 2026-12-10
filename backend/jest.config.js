// Las pruebas viven fuera del backend, en ../pruebas/backend (ver pruebas/README.md).
// Alias para no depender de rutas relativas largas:
//   @backend/...  -> carpeta backend/        (código que se prueba)
//   @pruebas/...  -> carpeta pruebas/backend (helpers compartidos)
module.exports = {
  testEnvironment: 'node',
  rootDir: __dirname,
  roots: ['<rootDir>/../pruebas/backend'],
  setupFiles: ['<rootDir>/../pruebas/backend/setup-env.js'],
  testMatch: ['**/*.test.js'],
  moduleNameMapper: {
    '^@backend/(.*)$': '<rootDir>/$1',
    '^@pruebas/(.*)$': '<rootDir>/../pruebas/backend/$1'
  },
  modulePaths: ['<rootDir>/node_modules'],
  collectCoverageFrom: ['src/**/*.js'],
  clearMocks: true,
  silent: true
}
