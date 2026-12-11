// Pruebas del frontend: viven en la carpeta tests/frontend de la raíz del proyecto.
// Se corren desde aquí (frontend) para usar sus node_modules: npm test
module.exports = {
  rootDir: __dirname,
  roots: ['<rootDir>/../tests/frontend_test'],
  modulePaths: ['<rootDir>/node_modules'],
  testEnvironment: 'jsdom',
  testEnvironmentOptions: { customExportConditions: ['node', 'node-addons'] },
  moduleFileExtensions: ['js', 'json', 'vue'],
 moduleNameMapper: {
  '^(\\.{1,2}/)+api(\\.js)?$': '<rootDir>/../tests/frontend_test/_mocks_/api.js',
  '^@/api(\\.js)?$': '<rootDir>/../tests/frontend_test/_mocks_/api.js',
  '^@/(.*)$': '<rootDir>/src/$1',
  '\\.(css|less|scss|sass)$': 'identity-obj-proxy'
},
  transform: {
    '^.+\\.vue$': '@vue/vue3-jest',
    '^.+\\.js$': ['babel-jest', { configFile: require('path').join(__dirname, 'babel.config.cjs') }]
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js']
}
