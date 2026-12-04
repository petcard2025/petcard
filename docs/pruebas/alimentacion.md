# Pruebas de alimentación

## Alcance y fuentes

Documenta las pruebas de consulta, historial por mascota, creación/edición/eliminación de planes, permisos de veterinario y validaciones nutricionales.

- [Consulta de planes](../../backend/tests/RF17-alimentacion/consulta-de-planes.test.js)
- [Gestión de planes](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js)
- [Validaciones de plan](../../backend/tests/RF17-alimentacion/validaciones-de-plan.test.js)
- Rutas implementadas en [nutrition.routes.js](../../backend/src/routes/nutrition.routes.js)

## Endpoints probados

| Método y endpoint | Acceso probado | Comportamiento probado | Código de ruta, lógica y prueba |
|---|---|---|---|
| `GET /api/alimentacion` | Requiere token. Administrador ve todos; veterinario ve los planes vinculados a mascotas y servicios que atendió. | Incluye los nombres de mascota y servicio. Veterinario sin perfil: `403`. | [Ruta](../../backend/src/routes/nutrition.routes.js#L9) · [controlador](../../backend/src/controllers/nutrition.controller.js#L6) · [prueba](../../backend/tests/RF17-alimentacion/consulta-de-planes.test.js) |
| `GET /api/alimentacion/mascota/:id_mascota` | Requiere token | Devuelve los planes de la mascota; prioriza el estado `Activo` y luego los IDs recientes. | [Ruta](../../backend/src/routes/nutrition.routes.js#L12) · [controlador](../../backend/src/controllers/nutrition.controller.js#L28) · [prueba](../../backend/tests/RF17-alimentacion/consulta-de-planes.test.js) |
| `POST /api/alimentacion` | Requiere token. Administrador puede crear; veterinario debe tener perfil y haber atendido esa mascota y servicio. | Crea y devuelve el ID del plan. | [Ruta](../../backend/src/routes/nutrition.routes.js#L15) · [controlador](../../backend/src/controllers/nutrition.controller.js#L36) · [prueba](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js) |
| `PUT /api/alimentacion/:id` | Requiere token. Administrador puede editar; veterinario debe haber atendido la mascota y servicio asociados al plan existente. | Actualiza campos del plan; no permite cambiar mascota ni servicio. | [Ruta](../../backend/src/routes/nutrition.routes.js#L18) · [controlador](../../backend/src/controllers/nutrition.controller.js#L52) · [prueba](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js) |
| `DELETE /api/alimentacion/:id` | Solo administrador | Elimina el plan indicado. Cliente y veterinario reciben `403`. | [Ruta](../../backend/src/routes/nutrition.routes.js#L21) · [controlador](../../backend/src/controllers/nutrition.controller.js#L68) · [prueba](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js) |

Las operaciones cubiertas responden `401` sin token. Las validaciones inválidas responden `400` antes de consultar la base de datos; errores de BD, `500`. Para un veterinario, el permiso de atención se comprueba antes de persistir.

## Ejemplo de plan

```json
{
  "ID_mascota": 3,
  "ID_servicio": 4,
  "Tipo_dieta": "BARF",
  "Frecuencia": "2 veces al día",
  "Alergias": "Pollo",
  "Horario": "8am - 6pm",
  "Calorias": 800,
  "Suplementos": "Omega 3",
  "Comidas": "Carne y vegetales",
  "Fecha_inicio": "2026-03-01",
  "Fecha_fin": "2026-06-01",
  "Observaciones": "Control mensual",
  "Diagnostico": "Sobrepeso leve",
  "Revision_nutricional": "Activo"
}
```

`ID_mascota` e `ID_servicio` son obligatorios al crear; los campos restantes son opcionales según las pruebas de validación. Calorías y fechas vacías se normalizan a `null`. Al editar, los IDs de mascota y servicio no se envían ni se modifican.

## Ubicación del código de las pruebas

- Consulta general del administrador: [consulta-de-planes.test.js línea 26](../../backend/tests/RF17-alimentacion/consulta-de-planes.test.js#L26)
- Consultas separadas por mascota: [consulta-de-planes.test.js línea 92](../../backend/tests/RF17-alimentacion/consulta-de-planes.test.js#L92)
- Creación por administrador: [gestion-de-planes.test.js línea 31](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js#L31)
- Rechazo al veterinario que no atendió: [gestion-de-planes.test.js línea 77](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js#L77)
- Campos protegidos al editar: [gestion-de-planes.test.js línea 127](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js#L127)
- Permisos al eliminar: [gestion-de-planes.test.js línea 190](../../backend/tests/RF17-alimentacion/gestion-de-planes.test.js#L190)
- Orden de las validaciones nutricionales: [validaciones-de-plan.test.js línea 104](../../backend/tests/RF17-alimentacion/validaciones-de-plan.test.js#L104)
- Validaciones API sin escribir en BD: [validaciones-de-plan.test.js línea 149](../../backend/tests/RF17-alimentacion/validaciones-de-plan.test.js#L149)

## Validaciones verificadas

- `Tipo_dieta`, `Frecuencia` y `Horario` admiten hasta 100 caracteres.
- `Calorias` es opcional o un entero entre 1 y 10 000.
- Las fechas son opcionales; deben ser fechas válidas (`YYYY-MM-DD`, o fecha ISO con hora). La fecha final no puede ser anterior a la inicial.
- La normalización convierte calorías textuales numéricas a número y los valores vacíos de calorías/fechas a `null`.
- La suite cubre altas y ediciones válidas e inválidas, comprobando que los errores no generen escrituras.

## Ejecutar

Desde PowerShell, estando en la raíz del proyecto (`petcard`):

```powershell
npm --prefix backend test -- --runInBand --runTestsByPath `
  "tests/RF17-alimentacion/consulta-de-planes.test.js" `
  "tests/RF17-alimentacion/gestion-de-planes.test.js" `
  "tests/RF17-alimentacion/validaciones-de-plan.test.js"
```

Si primero cambias a la carpeta `backend`, omite `backend/` y `--prefix`:

```powershell
cd backend
npm test -- --runInBand --runTestsByPath `
  "tests/RF17-alimentacion/consulta-de-planes.test.js" `
  "tests/RF17-alimentacion/gestion-de-planes.test.js" `
  "tests/RF17-alimentacion/validaciones-de-plan.test.js"
```

> **Pendientes identificados por las pruebas:** no está implementado el aislamiento de planes por propietario para clientes. También hay `test.todo` sobre los permisos de cliente para listar/crear/editar planes, `404` para eliminar o editar un plan inexistente como administrador y una ruta `/api/alimentacion/sugerido` que el frontend intenta llamar, pero que no existe en el backend.
