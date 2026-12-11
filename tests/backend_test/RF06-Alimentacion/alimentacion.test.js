const request = require('supertest');
const app = require('../../../backend/server');

describe('RF-06: Módulo de Gestión de Alimentación', () => {

  it('CP-01: Debería denegar la consulta si no se envía Token (401)', async () => {
    const res = await request(app).get('/api/alimentacion');
    expect(res.statusCode).toEqual(401);
    expect(res.body.error).toContain('Token no proporcionado');
  });

  it('CP-02: Debería denegar la consulta con un Token malformado (403)', async () => {
    const res = await request(app)
      .get('/api/alimentacion')
      .set('Authorization', 'Bearer 123456789');
    expect(res.statusCode).toEqual(403);
  });

  it('CP-03: Debería bloquear la creación de planes con Token falso (403)', async () => {
    const res = await request(app)
      .post('/api/alimentacion')
      .set('Authorization', 'Bearer token_falso_hacker')
      .send({ ID_mascota: 1, Tipo_dieta: 'BARF' });
    expect(res.statusCode).toEqual(403);
  });

  it('CP-04: Debería bloquear la eliminación de planes sin token (401)', async () => {
    const res = await request(app).delete('/api/alimentacion/1');
    expect(res.statusCode).toEqual(401);
  });
});