module.exports = {
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }]
  ],
  plugins: [
    // Este plugin convierte import.meta.env en algo que Jest entiende
    function transformMetaEnv() {
      return {
        visitor: {
          MetaProperty(path) {
            path.replaceWithSourceString('({ env: { VITE_API_URL: "http://localhost:3001/api" } })');
          }
        }
      };
    }
  ]
};