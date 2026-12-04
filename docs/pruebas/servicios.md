# Pruebas de servicios

## Alcance y fuentes

La suite comprueba el catálogo público, permisos de administración, creación, edición, eliminación y validaciones del nombre, categoría y precio.

- [Consulta y permisos](../../backend/tests/RF16-servicios/consulta-y-permisos.test.js)
- [Gestión de servicios](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js)
- [Validaciones de servicio](../../backend/tests/RF16-servicios/validaciones-de-servicio.test.js)
- Rutas implementadas en [service.routes.js](../../backend/src/routes/service.routes.js)

## Endpoints probados

| Método y endpoint | Acceso probado | Comportamiento | Código de ruta, lógica y prueba |
|---|---|---|---|
| `GET /api/servicios` | Público; también funciona con cualquier rol autenticado | Devuelve el catálogo completo o `[]` si no hay servicios. | [Ruta](../../backend/src/routes/service.routes.js#L8) · [controlador](../../backend/src/controllers/service.controller.js#L9) · [prueba](../../backend/tests/RF16-servicios/consulta-y-permisos.test.js#L14) |
| `POST /api/servicios` | Solo administrador | Crea un servicio y devuelve su ID. | [Ruta](../../backend/src/routes/service.routes.js#L11) · [controlador](../../backend/src/controllers/service.controller.js#L17) · [prueba](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L15) |
| `PUT /api/servicios/:id` | Solo administrador | Actualiza el servicio indicado. | [Ruta](../../backend/src/routes/service.routes.js#L14) · [controlador](../../backend/src/controllers/service.controller.js#L32) · [prueba](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L52) |
| `DELETE /api/servicios/:id` | Solo administrador | Elimina el servicio indicado; si tiene citas, vacunas o planes asociados, responde `409` con un mensaje claro. | [Ruta](../../backend/src/routes/service.routes.js#L17) · [controlador](../../backend/src/controllers/service.controller.js#L47) · [prueba](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L82) |

Para crear, editar o eliminar, las pruebas esperan `401` sin token y `403` con token inválido o rol cliente/veterinario. Errores de base de datos: `500`.

## Ejemplo de cuerpo

```json
{
  "Nombre": "Baño",
  "Descripcion": "Baño y secado",
  "Categoria": "Estética",
  "Precio": 35000
}
```

## Ubicación del código de las pruebas

- Catálogo público: [consulta-y-permisos.test.js línea 14](../../backend/tests/RF16-servicios/consulta-y-permisos.test.js#L14)
- Registro y parámetros SQL: [gestion-de-servicios.test.js línea 15](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L15)
- Precio vacío: [gestion-de-servicios.test.js línea 31](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L31)
- Precio cero: [gestion-de-servicios.test.js línea 37](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L37)
- Eliminación con referencias PostgreSQL/MySQL: [gestion-de-servicios.test.js línea 94](../../backend/tests/RF16-servicios/gestion-de-servicios.test.js#L94)

## Validaciones y reglas verificadas

- `Nombre` es obligatorio, texto de 2 a 120 caracteres.
- `Categoria` es opcional y no puede superar 100 caracteres.
- `Precio` es opcional; se acepta cero y valores numéricos decimales no negativos dentro del límite decimal `10,2`. Los valores vacíos se guardan como `null`.
- Al editar, omitir o enviar vacío el precio conserva el precio existente.
- Los datos inválidos responden `400` sin insertar ni actualizar. El permiso se verifica antes que los datos.
- El borrado con referencias existentes devuelve `409`; se cubren los códigos de error de PostgreSQL y MySQL.

## Ejecutar

Desde PowerShell, en la carpeta `backend`:

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF16-servicios/consulta-y-permisos.test.js" `
  "tests/RF16-servicios/gestion-de-servicios.test.js" `
  "tests/RF16-servicios/validaciones-de-servicio.test.js"
```

> **Pendientes identificados por las pruebas:** todavía hay `test.todo` para responder `404` si se intenta editar o eliminar un servicio inexistente y para impedir nombres duplicados.
