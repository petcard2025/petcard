# Pruebas de PETCARD

Todas las pruebas viven aquí, **fuera** de `backend/` y `frontend/`, ordenadas así:

```
pruebas/
├── backend/                     ← pruebas de la API (Jest + Supertest)
│   ├── cliente/        RF-0xx-nombre/*.test.js
│   ├── veterinario/    RF-001 … RF-019
│   ├── helpers/        ayudas compartidas (app, mockDb, auth, brecha…)
│   └── setup-env.js
└── frontend/                    ← pruebas de las pantallas (Vitest + Vue Test Utils)
    ├── cliente/        RF-0xx-nombre/*.test.js
    ├── veterinario/
    └── helpers/
```

La numeración **RF-001 … RF-019** es la del documento de requerimientos (ERS IEEE 830 v1.2).
(Por ahora esta entrega incluye solo las pruebas de **cliente** y **veterinario**; las del administrador se entregan aparte.)
Si un requerimiento aplica a más de un rol, se repite en la carpeta de cada rol.

## Cómo ejecutarlas

```bash
# Backend  (desde la carpeta backend/)
npm test                      # todas
npm test -- veterinario       # solo las del veterinario (o "cliente", "RF-011"…)
npm run test:brechas          # muestra el detalle de las brechas (ver abajo)

# Frontend (desde la carpeta frontend/, la primera vez: npm install)
npm test
npm run test:brechas
```

No necesitan base de datos ni servidor encendido: la BD, el correo y Google Calendar se simulan.

## Qué es una "BRECHA"

Una prueba que empieza por **`BRECHA ·`** comprueba algo que el documento de requerimientos exige y que el
sistema **todavía no cumple** (por ejemplo: "el veterinario no puede eliminar vacunas → 403", hoy responde 200).

* Con `npm test` esas pruebas aparecen en verde **mientras el sistema siga incumpliendo** el criterio.
* Cuando se corrija el código, la prueba pasa a rojo con un aviso: ya se puede cambiar `brecha(...)` por `test(...)`.
* Con `npm run test:brechas` se ejecutan como pruebas normales y fallan mostrando qué se esperaba y qué hace hoy el sistema.

Las funciones que hoy no existen en absoluto (por ejemplo los recordatorios automáticos programados) están como `test.todo`.

## Estado conocido antes de esta reorganización

Dos archivos de la carpeta `cliente/` ya fallaban antes de moverlos (están desactualizados respecto al código):
`RF-007-registrar-mascota/validators.test.js` y `RF-011-gestionar-citas/appointments.test.js`.
