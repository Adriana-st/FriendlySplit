import request from "supertest";
import { app } from "../../src/app";
import { UserModel } from "../../src/models/users";
import { RefreshTokenModel } from "../../src/models/refreshToken";
import { AuthService } from "../../src/services/auth";
import { api, clearDb, makeTrip, tripData } from '../helpers';

const user = { name: 'Adri', email: 'Adri@Example.com', password: 'a long password' };

const register = () => request(app).post('/api/v1/auth/register').send(user);
const login = () =>
  request(app).post('/api/v1/auth/login').send({ email: 'adri@example.com', password: user.password });

/** "refreshToken=abc; Path=/api/v1/auth; HttpOnly; ..." -> "refreshToken=abc" (what a browser sends back) */
const refreshCookie = (res: request.Response): string => (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

/** A token for a second user, to check that users cannot see or change each other's trips. */
const otherUserToken = new AuthService().createToken({
  sub: '64b7f0f0f0f0f0f0f0f0f0bb',
  email: 'other@example.com',
  name: 'Other',
});

beforeAll(async () => {
  await UserModel.init(); // build the unique email index before the duplicate-email test
});

beforeEach(clearDb);

describe('POST /api/v1/auth/register', () => {
  it('creates a user, lower-cases the email and never returns the password hash (201)', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ _id: expect.any(String), name: 'Adri', email: 'adri@example.com' });
    expect(res.body.passwordHash).toBeUndefined();
  });

  it('stores an argon2id hash, not the password', async () => {
    await register();

    const saved = await UserModel.findOne({ email: 'adri@example.com' }).select('+passwordHash');
    expect(saved!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(saved!.passwordHash).not.toContain(user.password);
  });

  it('returns 409 for an email that is already registered', async () => {
    await register();
    const res = await register();

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('An account with that email already exists');
  });

  it('returns 400 for invalid data', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: '', email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveLength(3);
  });
});

describe('POST /api/v1/auth/login', () => {
  it('returns an access token and sets an httpOnly refresh-token cookie (200)', async () => {
    await register();
    const res = await login();

    expect(res.status).toBe(200);
    // the access token is a JWT with the user's details inside
    const payload = new AuthService().verifyToken(res.body.token);
    expect(payload.name).toBe('Adri');
    expect(payload.email).toBe('adri@example.com');

    const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).toMatch(/^refreshToken=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toContain('SameSite=Strict');

    // one stored refresh token (only its hash) for this browser
    expect(await RefreshTokenModel.countDocuments()).toBe(1);
  });

  it('gives the same 401 message for a wrong password and an unknown email', async () => {
    await register();
    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'adri@example.com', password: 'wrong password' });
    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: user.password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });
});

describe('POST /api/v1/auth/refresh and /logout', () => {
  it('swaps the refresh cookie for a new access token and a new cookie (200)', async () => {
    await register();
    const loginCookie = refreshCookie(await login());

    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', loginCookie);

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(refreshCookie(res)).not.toBe(loginCookie); // rotated
    expect(await RefreshTokenModel.countDocuments()).toBe(1); // the old one was replaced
  });

  it('rejects a refresh token that was already used (401) and clears the cookie', async () => {
    await register();
    const loginCookie = refreshCookie(await login());
    await request(app).post('/api/v1/auth/refresh').set('Cookie', loginCookie);

    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', loginCookie);

    expect(res.status).toBe(401);
    expect((res.headers['set-cookie'] as unknown as string[])[0]).toContain('Expires=Thu, 01 Jan 1970');
  });

  it('returns 401 when there is no refresh cookie', async () => {
    const res = await request(app).post('/api/v1/auth/refresh');

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('No refresh token');
  });

  it('logout deletes the refresh token, so the cookie no longer works (204)', async () => {
    await register();
    const cookie = refreshCookie(await login());

    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie);
    expect(res.status).toBe(204);
    expect(await RefreshTokenModel.countDocuments()).toBe(0);

    const refresh = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(refresh.status).toBe(401);
  });
});

describe('protected routes', () => {
  it('GET /auth/me returns the logged-in user (200)', async () => {
    await register();
    const token = (await login()).body.token;

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.email).toBe('adri@example.com');
  });

  it('returns 401 for /trips without a token', async () => {
    const res = await request(app).get('/api/v1/trips');

    expect(res.status).toBe(401);
  });

  it('returns 401 for /trips with an invalid token', async () => {
    const res = await request(app).get('/api/v1/trips').set('Authorization', 'Bearer not.a.token');

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid or expired token');
  });

  it('lists only the logged-in user\'s trips', async () => {
    await makeTrip(); // owned by the test user
    await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${otherUserToken}`)
      .send(tripData({ name: 'Someone else\'s trip' }));

    const res = await api.get('/api/v1/trips');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].name).toBe('Lisbon City Break');
  });

  it('returns 403 when another user reads or changes the trip', async () => {
    const trip = await makeTrip(); // owned by the test user
    const asOther = (req: request.Test) => req.set('Authorization', `Bearer ${otherUserToken}`);

    const put = await asOther(request(app).put(`/api/v1/trips/${trip._id}`).send(tripData()));
    const del = await asOther(request(app).delete(`/api/v1/trips/${trip._id}`));
    const people = await asOther(request(app).get(`/api/v1/trips/${trip._id}/participants`));

    expect(put.status).toBe(403);
    expect(del.status).toBe(403);
    expect(people.status).toBe(403);
    expect(put.body.message).toBe('This trip belongs to another user');
  });
});
