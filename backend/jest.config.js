// Las pruebas viven en la carpeta tests/ de la raíz del proyecto (tests/backend).
// Se corren desde aquí (backend) para usar sus node_modules: npm test
module.exports = {
  rootDir: __dirname,
  roots: ['<rootDir>/../tests/backend_test'],
  modulePaths: ['<rootDir>/node_modules'],
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/../tests/backend_test/setup-env.js'],
  testMatch: ['**/*.test.js'],
  collectCoverageFrom: ['src/**/*.js'],
  clearMocks: true,
  silent: true
}
