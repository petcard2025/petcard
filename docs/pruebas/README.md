# Guia de ejecucion de las pruebas

Ejecute los comandos desde PowerShell dentro de la carpeta `backend`.

También puede ejecutar cualquier comando desde la raíz del proyecto agregando `--prefix backend`. Por ejemplo:

```powershell
npm --prefix backend test -- --runInBand
```

En las tablas de endpoints de cada documento, los enlaces **Ruta**, **controlador** y **prueba** llevan a la declaración de la ruta HTTP, la función que implementa su lógica y el test que la verifica. El prefijo `/api` y el montaje de cada grupo de rutas están en [routes/index.js](../../backend/src/routes/index.js#L22).

## Ejecutar todas las pruebas

```powershell
npm test -- --runInBand
```

## Ejecutar solo las pruebas completas de cada requisito

### RF01 - Autenticacion de usuario

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF01 – Autenticación de Usuario/inicio-de-sesion.test.js" `
  "tests/RF01 – Autenticación de Usuario/registro-de-usuario.test.js" `
  "tests/RF01 – Autenticación de Usuario/validaciones-de-registro.test.js" `
  "tests/integration/auth.routes.test.js" `
  "tests/integration/auth-extra.test.js" `
  "tests/integration/password-reset.test.js" `
  "tests/integration/recuperacion-de-contrasena.test.js"
```

### RF04 - Historial de servicios

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF04-historial-servicios/catalogo-de-servicios.test.js" `
  "tests/RF04-historial-servicios/historial-de-citas.test.js" `
  "tests/RF04-historial-servicios/historial-por-mascota.test.js"
```

### RF07 - Notificaciones

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF07-notificaciones/consulta-de-notificaciones.test.js" `
  "tests/RF07-notificaciones/gestion-de-notificaciones.test.js" `
  "tests/RF07-notificaciones/estadisticas-y-envio-automatico.test.js"
```

### RF08 - Agendamiento de citas

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF08-agendamiento-citas/confirmacion.test.js" `
  "tests/RF08-agendamiento-citas/disponibilidad.test.js" `
  "tests/RF08-agendamiento-citas/reglas-de-fecha-y-hora.test.js" `
  "tests/RF08-agendamiento-citas/reserva.test.js"
```

Tambien puede ejecutar las pruebas de citas existentes en integracion:

```powershell
npm test -- --runInBand --runTestsByPath "tests/integration/appointments.test.js"
```

### RF11 - Inicio de sesion del administrador

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF11-inicio-sesion-administrador/acceso-al-panel.test.js" `
  "tests/RF11-inicio-sesion-administrador/credenciales-contra-la-bd.test.js" `
  "tests/RF11-inicio-sesion-administrador/proteccion-fuerza-bruta.test.js" `
  "tests/RF11-inicio-sesion-administrador/solo-personal-autorizado.test.js" `
  "tests/integration/limite-de-intentos.test.js"
```

### RF14 - Mascotas

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF14-mascotas/gestion-de-mascotas.test.js" `
  "tests/RF14-mascotas/validaciones-de-mascota.test.js"
```

### RF16 - Servicios

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF16-servicios/consulta-y-permisos.test.js" `
  "tests/RF16-servicios/gestion-de-servicios.test.js" `
  "tests/RF16-servicios/validaciones-de-servicio.test.js"
```

### RF17 - Alimentacion

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF17-alimentacion/consulta-de-planes.test.js" `
  "tests/RF17-alimentacion/gestion-de-planes.test.js" `
  "tests/RF17-alimentacion/validaciones-de-plan.test.js"
```

Tambien puede ejecutar las pruebas de nutricion existentes en integracion:

```powershell
npm test -- --runInBand --runTestsByPath "tests/integration/nutrition.test.js"
```

## Ejecutar una sola prueba

Use `-t` junto con el nombre exacto del bloque o caso:

```powershell
npm test -- --runInBand --runTestsByPath "tests/RF14-mascotas/gestion-de-mascotas.test.js" -t "Gestión de Mascotas"
```

Para ver el reporte de cobertura:

```powershell
npm run test:coverage -- --runInBand
```
