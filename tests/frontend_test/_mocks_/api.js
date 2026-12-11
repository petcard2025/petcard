// Este es un mock para simular las respuestas de la API sin llamar al backend real
export const usuariosAPI = {
  crear: async (datos) => ({ ID_usuario: 1, ...datos })
};

export const clientesAPI = {
  crear: async (datos) => ({ ID_cliente: 1, ...datos }),
  obtenerPorUsuario: async () => [{ ID_cliente: 1, Direccion: 'Calle 123' }]
};

export const mascotasAPI = {
  obtenerPorCliente: async () => [{ ID_mascota: 1, Nombre: 'Firulais', Especie: 'Perro' }]
};

export const vacunasAPI = {
  obtenerPorMascota: async () => []
};

// ---- Agregado para las pruebas de frontend de Diego (RF05, RF10, RF15) ----
// Cada prueba puede cambiar la respuesta con jest.spyOn(objetoAPI, 'metodo').mockResolvedValue(...)
export const API_URL = 'http://localhost:3001/api'

export const citasAPI = {
  obtener: async () => [],
  crear: async (datos) => ({ ID_cita: 1, ...datos }),
  actualizar: async () => ({ message: 'Cita actualizada' }),
  actualizarParcial: async () => ({ message: 'Cita actualizada parcialmente' }),
  eliminar: async () => ({ message: 'Cita eliminada' })
};

export const serviciosAPI = {
  obtener: async () => [{ ID_servicio: 3, Nombre: 'Vacunación' }]
};

export const veterinariosAPI = {
  obtener: async () => [{ ID_veterinario: 6, Nombre: 'Dra. Ana' }]
};

export const administradoresAPI = {
  obtener: async () => [],
  crear: async (datos) => ({ ID_administrador: 12, ID_usuario: 70, ...datos, Rol: 'administrador' })
};


// ---- Agregado para RF01, RF04, RF07, RF08, RF11 y RF14 ----
Object.assign(mascotasAPI, {
  crear: async (datos) => ({ ID_mascota: 10, ...datos }),
  actualizar: async () => ({ message: 'Mascota actualizada' }),
  eliminar: async () => ({ message: 'Mascota desactivada' })
});

Object.assign(vacunasAPI, {
  crear: async (datos) => ({ ID_carnetVacunas: 1, ...datos }),
  actualizar: async () => ({ message: 'Vacuna actualizada' })
});

export const loginAPI = {
  loginUsuario: async () => ({ message: 'Login exitoso', token: 'token_prueba', usuario: { ID_usuario: 1, Nombre: 'Ana', Rol: 'cliente' } }),
  loginAdmin: async () => ({ message: 'Login exitoso', token: 'token_prueba', usuario: { ID_usuario: 1, Nombre: 'Luis', Rol: 'administrador' } })
};

export const notificacionesAPI = {
  obtener: async () => [],
  obtenerPorUsuario: async () => [],
  marcarComoLeida: async () => ({ message: 'Notificación marcada como leída' }),
  marcarMultiplesComoLeidas: async () => ({ message: 'Notificaciones marcadas como leídas' }),
  eliminar: async () => ({ message: 'Notificación eliminada' })
};

export const perfilAPI = {
  obtener: async () => ({ ID_usuario: 1, Nombre: 'Test', Rol: 'cliente' }),
  guardar: async (datos) => ({ ID_usuario: 1, ...datos })
};

// ---- Agregado para RF13 (gestión de usuarios del administrador) ----
Object.assign(usuariosAPI, {
  obtener: async () => [],
  actualizar: async () => ({ message: 'Usuario actualizado' }),
  eliminar: async () => ({ message: 'Usuario eliminado' })
});

// ---- Agregado para RF16 (gestión de servicios del administrador) ----
Object.assign(serviciosAPI, {
  crear: async (datos) => ({ ID_servicio: 20, ...datos }),
  actualizar: async () => ({ message: 'Servicio actualizado' }),
  eliminar: async () => ({ message: 'Servicio eliminado' })
});
