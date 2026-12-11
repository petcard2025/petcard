const request = require('supertest');
const app = require('../../../backend/server');

describe('RF-12: Cierre de Sesión y Seguridad de Rutas (Todos los Roles)', () => {

  it('CP-01: Rol Cliente - Debería denegar el acceso a sus mascotas tras cerrar sesión (401)', async () => {
    const res = await request(app)
      .get('/api/mascotas/cliente/1')
      .set('Authorization', ''); // Token vacío (simula logout)
    
    expect(res.statusCode).toEqual(401);
    expect(res.body.error).toContain('Token no proporcionado');
  });

  it('CP-02: Rol Veterinario - Debería denegar el acceso a la agenda tras cerrar sesión (401)', async () => {
    const res = await request(app)
      .get('/api/citas')
      .set('Authorization', '');
    
    expect(res.statusCode).toEqual(401);
  });

  it('CP-03: Rol Administrador - Debería denegar el acceso al panel de usuarios tras cerrar sesión (401)', async () => {
    const res = await request(app)
      .get('/api/usuarios')
      .set('Authorization', '');
    
    expect(res.statusCode).toEqual(401);
  });

  it('CP-04: Debería denegar acceso si se envía un Token alterado (403)', async () => {
    const res = await request(app)
      .get('/api/mascotas')
      .set('Authorization', 'Bearer token_inventado_que_no_existe');
    
    expect(res.statusCode).toEqual(403);
    expect(res.body.error).toContain('Token invalido o expirado');
  });

  it('CP-05: Debería rechazar un login con contraseña incorrecta (401)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ Correo: 'admin@gmail.com', Contrasena: 'clave_incorrecta_123' });
    
    expect(res.statusCode).toEqual(401);
    expect(res.body.error).toContain('incorrectos');
  });

  it('CP-06: Debería rechazar un login si el correo no existe (401)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ Correo: 'noexiste@test.com', Contrasena: '123' });
    
    expect(res.statusCode).toEqual(401);
  });
});