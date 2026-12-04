# Pruebas de notificaciones

## Alcance y fuentes

Las pruebas cubren consultas, estadísticas, CRUD, marcado de lectura, operaciones masivas y creación automática con o sin SMS. Se simulan la base de datos y el proveedor SMS.

- [Consulta de notificaciones](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js)
- [Gestión de notificaciones](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js)
- [Estadísticas y envío automático](../../backend/tests/RF07-notificaciones/estadisticas-y-envio-automatico.test.js)
- Rutas implementadas en [notification.routes.js](../../backend/src/routes/notification.routes.js)

## Endpoints probados

Todas estas rutas requieren `Authorization: Bearer <JWT>`. Sin token, las pruebas esperan `401`; con token inválido, `403`.

| Método y endpoint | Uso probado | Código de ruta, lógica y prueba |
|---|---|---|
| `GET /api/notificaciones` | Lista notificaciones con nombre de usuario y fecha descendente. | [Ruta](../../backend/src/routes/notification.routes.js#L12) · [controlador](../../backend/src/controllers/notification.controller.js#L6) · [prueba](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js) |
| `GET /api/notificaciones/estadisticas` | Devuelve contadores globales: `total`, `leidas`, `no_leidas`. | [Ruta](../../backend/src/routes/notification.routes.js#L18) · [controlador](../../backend/src/controllers/notification.controller.js#L146) · [prueba](../../backend/tests/RF07-notificaciones/estadisticas-y-envio-automatico.test.js) |
| `GET /api/notificaciones/usuario/:idUsuario` | Lista las notificaciones del usuario indicado. | [Ruta](../../backend/src/routes/notification.routes.js#L27) · [controlador](../../backend/src/controllers/notification.controller.js#L67) · [prueba](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js) |
| `GET /api/notificaciones/usuario/:idUsuario/no-leidas` | Lista las notificaciones no leídas (`Leida = 0`). | [Ruta](../../backend/src/routes/notification.routes.js#L30) · [controlador](../../backend/src/controllers/notification.controller.js#L79) · [prueba](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js) |
| `GET /api/notificaciones/usuario/:idUsuario/estadisticas` | Devuelve contadores filtrados por usuario. | [Ruta](../../backend/src/routes/notification.routes.js#L33) · [controlador](../../backend/src/controllers/notification.controller.js#L160) · [prueba](../../backend/tests/RF07-notificaciones/estadisticas-y-envio-automatico.test.js) |
| `GET /api/notificaciones/:id` | Devuelve una notificación; si no existe, responde `404`. | [Ruta](../../backend/src/routes/notification.routes.js#L39) · [controlador](../../backend/src/controllers/notification.controller.js#L91) · [prueba](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js) |
| `POST /api/notificaciones` | Crea una notificación. Si `Canal` es `SMS`, intenta enviar el mensaje y reporta `sms_enviado` y, si aplica, `sms_error`. | [Ruta](../../backend/src/routes/notification.routes.js#L15) · [controlador](../../backend/src/controllers/notification.controller.js#L20) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |
| `PUT /api/notificaciones/:id` | Actualiza mensaje, tipo y canal. | [Ruta](../../backend/src/routes/notification.routes.js#L40) · [controlador](../../backend/src/controllers/notification.controller.js#L46) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |
| `PATCH /api/notificaciones/:id/marcar-como-leida` | Marca una notificación como leída y registra la fecha. | [Ruta](../../backend/src/routes/notification.routes.js#L42) · [controlador](../../backend/src/controllers/notification.controller.js#L100) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |
| `PATCH /api/notificaciones/marcar-como-leidas/bulk` | Marca como leídos los IDs recibidos en `ids`; responde con el número actualizado. | [Ruta](../../backend/src/routes/notification.routes.js#L21) · [controlador](../../backend/src/controllers/notification.controller.js#L112) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |
| `DELETE /api/notificaciones/:id` | Elimina una notificación. | [Ruta](../../backend/src/routes/notification.routes.js#L41) · [controlador](../../backend/src/controllers/notification.controller.js#L59) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |
| `DELETE /api/notificaciones/bulk` | Elimina los IDs recibidos en `ids` con una sola operación. | [Ruta](../../backend/src/routes/notification.routes.js#L24) · [controlador](../../backend/src/controllers/notification.controller.js#L125) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |
| `DELETE /api/notificaciones/usuario/:idUsuario/todas` | Elimina las notificaciones del usuario y devuelve el total eliminado. | [Ruta](../../backend/src/routes/notification.routes.js#L36) · [controlador](../../backend/src/controllers/notification.controller.js#L138) · [prueba](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js) |

Las rutas masivas responden `400` si `ids` falta, está vacío o no es un arreglo. Los errores de BD cubiertos responden `500`. La creación automática también se prueba directamente a través de `crearNotificacionAutomatica`: por defecto guarda una notificación de sistema sin SMS; con canal SMS busca el teléfono antes del envío.

### Ejemplos de cuerpo

```json
{
  "ID_usuario": 5,
  "ID_sistemaCorreo": 1,
  "Mensaje": "Tu cita es mañana",
  "Tipo": "Recordatorio",
  "Canal": "Sistema"
}
```

Para operaciones masivas, enviar `{"ids":[1,2,3]}`.

## Ubicación del código de las pruebas

- Consulta por usuario: [consulta-de-notificaciones.test.js línea 58](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js#L58)
- Notificación inexistente: [consulta-de-notificaciones.test.js línea 107](../../backend/tests/RF07-notificaciones/consulta-de-notificaciones.test.js#L107)
- Creación sin SMS: [gestion-de-notificaciones.test.js línea 35](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js#L35)
- Creación y envío por SMS: [gestion-de-notificaciones.test.js línea 45](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js#L45)
- Marcado masivo como leída: [gestion-de-notificaciones.test.js línea 136](../../backend/tests/RF07-notificaciones/gestion-de-notificaciones.test.js#L136)

## Permisos: comportamiento actual

Las pruebas verifican que las rutas requieran token. La mayoría de endpoints no tiene una comprobación de rol específica en las rutas. Hay `test.todo` que señalan que deberían revisarse los permisos para listar todas las notificaciones, administrar notificaciones manualmente y evitar que una persona lea, marque o borre notificaciones de otro usuario. Por tanto, los tests actuales no deben interpretarse como garantía de aislamiento entre usuarios.

## Ejecutar

Desde PowerShell, en la carpeta `backend`:

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF07-notificaciones/consulta-de-notificaciones.test.js" `
  "tests/RF07-notificaciones/gestion-de-notificaciones.test.js" `
  "tests/RF07-notificaciones/estadisticas-y-envio-automatico.test.js"
```
