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