const request = require('supertest');
const app = require('../../../backend/server');

describe('RF-02: Módulo de Registro de Usuarios', () => {
  
  const nuevoUsuario = {
    Nombre: 'Laura QA Tester',
    Correo: `laura_${Date.now()}@petcard.com`,
    Contrasena: 'Password123!',
    Rol: 'cliente'
  };

  it('CP-01: Debería registrar un usuario válido y retornar 200', async () => {
    const res = await request(app)
      .post('/api/usuarios')
      .send(nuevoUsuario);
    
    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('ID_usuario');
    expect(res.body.Nombre).toBe(nuevoUsuario.Nombre);
    expect(res.body.Correo).toBe(nuevoUsuario.Correo);
  });

  it('CP-02: Debería fallar (400) si falta el campo correo', async () => {
    const res = await request(app)
      .post('/api/usuarios')
      .send({ ...nuevoUsuario, Correo: '' });
    
    expect(res.statusCode).toEqual(400);
    expect(res.body.error).toContain('Faltan campos obligatorios');
  });

  it('CP-03: Debería fallar (400) si falta la contraseña', async () => {
    const res = await request(app)
      .post('/api/usuarios')
      .send({ Nombre: 'Sin Pass', Correo: 'test@test.com', Rol: 'cliente' });
    
    expect(res.statusCode).toEqual(400);
  });

  it('CP-04: No debería permitir registrar dos usuarios con el mismo correo', async () => {
    const res = await request(app)
      .post('/api/usuarios')
      .send(nuevoUsuario); // Repetimos el correo del CP-01
    
    expect(res.statusCode).not.toEqual(200); 
    expect(res.body).toHaveProperty('error');
  });

  it('CP-05: Por seguridad, la API nunca debe devolver la contraseña', async () => {
    const res = await request(app)
      .post('/api/usuarios')
      .send({ ...nuevoUsuario, Correo: `seguro_${Date.now()}@test.com` });
    
    expect(res.body.Contrasena).toBeUndefined();
  });
});