const request = require('supertest');
const app = require('../../../backend/server');

describe('RF-18: Gestión del Carnet de Vacunas', () => {

  it('CP-01: Debería rechazar la creación de vacuna sin sesión (401)', async () => {
    const res = await request(app)
      .post('/api/vacunas')
      .send({ ID_mascota: 1, Nombre_vacuna: 'Moquillo' });
    expect(res.statusCode).toEqual(401);
  });

  it('CP-02: Debería rechazar la creación con un token inválido (403)', async () => {
    const res = await request(app)
      .post('/api/vacunas')
      .set('Authorization', 'Bearer token_inventado')
      .send({ ID_mascota: 1 });
    expect(res.statusCode).toEqual(403);
  });

  it('CP-03: Debería denegar la modificación de vacunas sin sesión (401)', async () => {
    const res = await request(app)
      .put('/api/vacunas/1')
      .send({ Nombre_vacuna: 'Modificada' });
    expect(res.statusCode).toEqual(401);
  });

  it('CP-04: Debería denegar el borrado de vacunas sin sesión (401)', async () => {
    const res = await request(app).delete('/api/vacunas/1');
    expect(res.statusCode).toEqual(401);
  });
});