// Ejecuta las pruebas mostrando las BRECHAS como pruebas normales (fallan y explican qué falta en el backend).
// Uso:  npm run test:brechas            (todas)
//       npm run test:brechas -- veterinario   (solo las de una carpeta o archivo)
const { spawnSync } = require('child_process')
const r = spawnSync('npx', ['jest', '-t', 'BRECHA', '--silent=false', ...process.argv.slice(2)], {
  stdio: 'inherit', shell: true, cwd: require('path').resolve(__dirname, '../../backend'),
  env: { ...process.env, VER_BRECHAS: '1' }
})
process.exit(r.status ?? 1)
