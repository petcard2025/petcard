# Pruebas de autenticación de usuario

## Alcance

Documenta el registro, el inicio de sesión, el acceso de administrador y la recuperación de contraseña. Las pruebas son de Jest; las pruebas HTTP usan Supertest y simulan la base de datos y el correo.

## Archivos de prueba

- [Inicio de sesión](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/inicio-de-sesion.test.js): login de usuario, token, errores y migración de contraseñas antiguas.
- [Registro](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/registro-de-usuario.test.js): creación pública de usuario, datos y contraseñas.
- [Validaciones de registro](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/validaciones-de-registro.test.js): reglas unitarias de nombre, correo, teléfono, contraseña y dirección.
- [Acceso al panel](../../backend/tests/RF11-inicio-sesion-administrador/acceso-al-panel.test.js): acceso autorizado al panel administrativo.
- [Credenciales contra la base de datos](../../backend/tests/RF11-inicio-sesion-administrador/credenciales-contra-la-bd.test.js): comparación de credenciales contra la BD.
- [Protección contra fuerza bruta](../../backend/tests/RF11-inicio-sesion-administrador/proteccion-fuerza-bruta.test.js): límite de intentos del inicio de sesión administrativo.
- [Solo personal autorizado](../../backend/tests/RF11-inicio-sesion-administrador/solo-personal-autorizado.test.js): rechazo de roles no autorizados.
- [Rutas de autenticación](../../backend/tests/integration/auth.routes.test.js) y [casos adicionales](../../backend/tests/integration/auth-extra.test.js): login de cliente y administrador, errores y autorización.
- [Recuperación de contraseña](../../backend/tests/integration/recuperacion-de-contrasena.test.js) y [pruebas complementarias](../../backend/tests/integration/password-reset.test.js): solicitud y uso de código de recuperación.

## Endpoints y comportamiento cubierto

| Método y endpoint | Acceso | Comportamiento probado | Código de ruta, lógica y prueba |
|---|---|---|---|
| `POST /api/usuarios` | Público | Crea una cuenta. Responde con los datos del usuario y no incluye la contraseña. El nombre persistido combina nombre y apellido. [Ruta](../../backend/src/routes/user.routes.js#L11) · [controlador](../../backend/src/controllers/user.controller.js#L17) · [prueba](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/registro-de-usuario.test.js) |
| `POST /api/auth/login` | Público | Valida correo y contraseña; si son correctos, responde `200`, token JWT de 24 horas y datos sin contraseña. Credenciales incorrectas: `401`; datos incompletos o de tipo inválido: `400`; error de BD: `500`. [Ruta](../../backend/src/routes/auth.routes.js#L7) · [controlador](../../backend/src/controllers/auth.controller.js#L35) · [prueba](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/inicio-de-sesion.test.js) |
| `POST /api/auth/login-admin` | Público | Login para el panel. Las pruebas verifican credenciales incorrectas y que una cuenta cliente no pueda entrar como administrador (`403`). [Ruta](../../backend/src/routes/auth.routes.js#L10) · [controlador](../../backend/src/controllers/auth.controller.js#L91) · [prueba](../../backend/tests/RF11-inicio-sesion-administrador/credenciales-contra-la-bd.test.js) |
| `POST /api/auth/forgot-password` | Público | Recibe `{ "Correo": "..." }`. Envía un código de seis dígitos cuando la cuenta existe. La respuesta no revela si el correo está registrado. [Ruta](../../backend/src/routes/auth.routes.js#L13) · [controlador](../../backend/src/controllers/auth.controller.js#L150) · [prueba](../../backend/tests/integration/recuperacion-de-contrasena.test.js) |
| `POST /api/auth/reset-password` | Público | Recibe correo, código y contraseña nueva; verifica expiración, correspondencia del correo y uso único del código, y guarda la contraseña cifrada. [Ruta](../../backend/src/routes/auth.routes.js#L16) · [controlador](../../backend/src/controllers/auth.controller.js#L187) · [prueba](../../backend/tests/integration/recuperacion-de-contrasena.test.js) |

### Ejemplos de peticiones

Registro:

```http
POST /api/usuarios
Content-Type: application/json

{
  "Nombre": "Ana",
  "Apellido": "Pérez",
  "Correo": "ana@gmail.com",
  "Telefono": "3001234567",
  "Contrasena": "Clave123!",
  "Direccion": "Calle 10 # 5-20",
  "Rol": "cliente"
}
```

Login:

```http
POST /api/auth/login
Content-Type: application/json

{
  "Correo": "ana@gmail.com",
  "Contrasena": "Clave123!"
}
```

Recuperación: `forgot-password` recibe `{"Correo":"ana@gmail.com"}`. Para restablecer, el cuerpo de `reset-password` es `{"Correo":"ana@gmail.com","codigo":"123456","nuevaContrasena":"NuevaClave1!"}`. El código de prueba es ilustrativo; en uso real se debe utilizar el código recibido por correo.

## Ubicación del código de las pruebas

- Inicio de sesión exitoso: [inicio-de-sesion.test.js línea 28](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/inicio-de-sesion.test.js#L28)
- Migración de contraseña antigua: [inicio-de-sesion.test.js línea 103](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/inicio-de-sesion.test.js#L103)
- Registro y cifrado bcrypt: [registro-de-usuario.test.js línea 45](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/registro-de-usuario.test.js#L45)
- Datos inválidos sin ejecutar INSERT: [registro-de-usuario.test.js línea 87](../../backend/tests/RF01%20%E2%80%93%20Autenticaci%C3%B3n%20de%20Usuario/registro-de-usuario.test.js#L87)
- Login administrativo contra la base de datos: [credenciales-contra-la-bd.test.js línea 26](../../backend/tests/RF11-inicio-sesion-administrador/credenciales-contra-la-bd.test.js#L26)

## Validaciones verificadas

- Nombre y apellido: entre 2 y 50 caracteres, letras y espacios sencillos; admite letras acentuadas y `ñ`.
- Correo con formato válido; teléfono de exactamente diez dígitos.
- Registro: contraseña de al menos ocho caracteres con mayúscula, número y carácter especial; dirección de 5 a 255 caracteres y sin caracteres no permitidos.
- Contraseña de registro y contraseña de recuperación se guardan con bcrypt. El login también migra una contraseña antigua en texto plano al formato bcrypt si la autenticación tiene éxito.
- En login, correo inexistente y contraseña incorrecta producen el mismo mensaje para no distinguir cuál dato falló.
- Los códigos de recuperación duran cinco minutos y son de un solo uso.

> **Pendientes identificados por las pruebas:** el código de recuperación solo exige seis caracteres para la contraseña nueva (no todas las reglas de registro); además, existe un `test.todo` para exigir siempre el correo junto al código. El acceso de rol a `/login` también está señalado como decisión pendiente.

## Ejecutar

Desde PowerShell, en la carpeta `backend`:

```powershell
npm test -- --runInBand --runTestsByPath `
  "tests/RF01 – Autenticación de Usuario/inicio-de-sesion.test.js" `
  "tests/RF01 – Autenticación de Usuario/registro-de-usuario.test.js" `
  "tests/RF01 – Autenticación de Usuario/validaciones-de-registro.test.js" `
  "tests/RF11-inicio-sesion-administrador/acceso-al-panel.test.js" `
  "tests/RF11-inicio-sesion-administrador/credenciales-contra-la-bd.test.js" `
  "tests/RF11-inicio-sesion-administrador/proteccion-fuerza-bruta.test.js" `
  "tests/RF11-inicio-sesion-administrador/solo-personal-autorizado.test.js" `
  "tests/integration/auth.routes.test.js" `
  "tests/integration/auth-extra.test.js" `
  "tests/integration/limite-de-intentos.test.js" `
  "tests/integration/password-reset.test.js" `
  "tests/integration/recuperacion-de-contrasena.test.js"
```
