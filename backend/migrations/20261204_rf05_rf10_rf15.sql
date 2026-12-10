-- Ejecutar una vez en PostgreSQL/Supabase antes de desplegar RF05, RF10 y RF15.

-- RF10: alias de inicio de sesión propio del administrador.
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS nombre_usuario varchar(80);
CREATE UNIQUE INDEX IF NOT EXISTS usuario_nombre_usuario_uq
  ON usuario (lower(nombre_usuario))
  WHERE nombre_usuario IS NOT NULL;

-- RF15: evita dobles reservas incluso si dos solicitudes llegan a la vez.
-- Las citas canceladas liberan el horario para una nueva reserva.
CREATE UNIQUE INDEX IF NOT EXISTS cita_veterinario_horario_activo_uq
  ON cita (id_veterinario, fecha, hora)
  WHERE lower(coalesce(estado, 'pendiente')) NOT IN ('cancelada', 'cancelado');

-- RF05 usa la tabla veterinario_carnetvacunas existente para guardar
-- el profesional responsable asociado a cada registro de vacuna.
