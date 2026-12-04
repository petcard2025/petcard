# Pruebas de mascotas

## Alcance y fuentes

Las pruebas cubren consultas, permisos, alta, edición, desactivación lógica y validaciones. Se ejecutan como pruebas HTTP con Supertest; las consultas SQL se simulan.

- [Gestión de mascotas](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js)
- [Validaciones de mascota](../../backend/tests/RF14-mascotas/validaciones-de-mascota.test.js)
- Rutas implementadas en [pet.routes.js](../../backend/src/routes/pet.routes.js)

## Endpoints probados

| Método y endpoint | Permiso probado | Resultado | Código de ruta, lógica y prueba |
|---|---|---|---|
| `GET /api/mascotas` | Administrador | Lista mascotas activas e incluye el nombre del dueño. Cliente y veterinario reciben `403`. | [Ruta](../../backend/src/routes/pet.routes.js#L8) · [controlador](../../backend/src/controllers/pet.controller.js#L6) · [prueba](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L29) |
| `GET /api/mascotas/catalogo` | Veterinario o administrador | Lista mascotas activas para el catálogo; normaliza especies y no expone contacto del dueño. Cliente recibe `403`. | [Ruta](../../backend/src/routes/pet.routes.js#L11) · [controlador](../../backend/src/controllers/pet.controller.js#L35) · [prueba](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L83) |
| `GET /api/mascotas/cliente/:id_cliente` | Token válido | Devuelve la lista de mascotas activas del cliente indicado; una lista sin resultados es `[]`. | [Ruta](../../backend/src/routes/pet.routes.js#L14) · [controlador](../../backend/src/controllers/pet.controller.js#L55) · [prueba](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L51) |
| `POST /api/mascotas` | Token válido | Crea una mascota y devuelve su identificador y datos principales. | [Ruta](../../backend/src/routes/pet.routes.js#L17) · [controlador](../../backend/src/controllers/pet.controller.js#L63) · [prueba](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L126) |
| `PUT /api/mascotas/:id` | Token válido | Actualiza los campos de la mascota indicada; no cambia el dueño (`ID_cliente`). | [Ruta](../../backend/src/routes/pet.routes.js#L20) · [controlador](../../backend/src/controllers/pet.controller.js#L78) · [prueba](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L144) |
| `DELETE /api/mascotas/:id` | Token válido | Desactiva la mascota (`Estado='inactivo'`); no elimina físicamente la fila. | [Ruta](../../backend/src/routes/pet.routes.js#L23) · [controlador](../../backend/src/controllers/pet.controller.js#L93) · [prueba](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L166) |

Las rutas protegidas responden `401` si falta el token. Los errores de base de datos probados responden `500`.

## Datos y validaciones

Ejemplo usado al crear:

```json
{
  "ID_cliente": 3,
  "Fecha_nacimiento": "2022-05-10",
  "Nombre": "Firulais",
  "Especie": "Perro",
  "Sexo": "Macho",
  "Foto": "foto.png",
  "Raza": "Criollo",
  "Peso": 12
}
```

El validador prueba que:

- El nombre tenga entre 2 y 30 caracteres y contenga letras/espacios válidos. Se rechazan números, símbolos, emoji, valores vacíos o de tipo incorrecto.
- El sexo sea exactamente `Macho` o `Hembra`.
- El peso sea numérico, mayor que cero y no supere 90 kg. El peso vacío es opcional y se acepta.
- La validación se aplica tanto a `POST` como a `PUT`; los datos no válidos responden `400` sin ejecutar una consulta de escritura.

## Ubicación del código de las pruebas

- Registro de mascota: [gestion-de-mascotas.test.js línea 127](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L127)
- Desactivación lógica: [gestion-de-mascotas.test.js línea 167](../../backend/tests/RF14-mascotas/gestion-de-mascotas.test.js#L167)
- Validación de nombre ausente o inválido: [validaciones-de-mascota.test.js línea 36](../../backend/tests/RF14-mascotas/validaciones-de-mascota.test.js#L36)
- Validaciones por API sin escritura en BD: [validaciones-de-mascota.test.js línea 95](../../backend/tests/RF14-mascotas/validaciones-de-mascota.test.js#L95)

## Ejecutar

Desde PowerShell, en la carpeta `backend`:

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF14-mascotas/gestion-de-mascotas.test.js" `
  "tests/RF14-mascotas/validaciones-de-mascota.test.js"
```

> **Pendientes identificados por las pruebas:** actualmente no se verifica que un cliente solo pueda consultar, editar o desactivar sus propias mascotas. También hay pruebas pendientes para devolver `404` al editar/desactivar un identificador inexistente y para validar un `ID_cliente` al crear.
