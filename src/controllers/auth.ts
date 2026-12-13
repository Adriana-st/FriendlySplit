import { CookieOptions, Request, Response } from 'express';
import { AuthService, REFRESH_TOKEN_MS } from '../services/auth';
import { handleError } from '../utils/errors';

const authService = new AuthService();

const REFRESH_COOKIE = 'refreshToken';

const refreshCookieOptions: CookieOptions = {
  httpOnly: true,       // JavaScript in the browser cannot read or change it
  secure: false,        // true in production, so it is only sent over https
  sameSite: 'strict',
  path: '/api/v1/auth', // only sent to the auth routes (refresh and logout)
  maxAge: REFRESH_TOKEN_MS,
};

// clearCookie needs the same options (except maxAge), or the browser keeps the cookie
const clearCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: false,
  sameSite: 'strict',
  path: '/api/v1/auth',
};

export class AuthController {

  /**
   * @openapi
   * /auth/register:
   *   post:
   *     summary: Register a new user
   *     tags:
   *       - Auth
   *     security: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             $ref: '#/components/schemas/RegisterInput'
   *     responses:
   *       201:
   *         description: User created (the password hash is never returned)
   *         content:
   *           application/json:
   *             schema:
   *               $ref: '#/components/schemas/User'
   *       400:
   *         $ref: '#/components/responses/ValidationError'
   *       409:
   *         description: An account with that email already exists
   *       500:
   *         description: Internal server error
   */
  register = async (req: Request, res: Response): Promise<void> => {
    try {
      const { name, email, password } = req.body;
      const user = await authService.register(name, email, password);
      res.status(201).json(user);
    } catch (error) {
      handleError(res, error, 'Error registering');
    }
  };

  /**
   * @openapi
   * /auth/login:
   *   post:
   *     summary: Log in, receive an access token and a refresh-token cookie
   *     tags:
   *       - Auth
   *     security: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             $ref: '#/components/schemas/LoginInput'
   *     responses:
   *       200:
   *         description: Logged in. Returns { token } and sets the httpOnly refreshToken cookie
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 token:
   *                   type: string
   *                   description: Access token (JWT), sent as Authorization Bearer
   *       400:
   *         $ref: '#/components/responses/ValidationError'
   *       401:
   *         description: Invalid email or password
   *       500:
   *         description: Internal server error
   */
  login = async (req: Request, res: Response): Promise<void> => {
    try {
      const { email, password } = req.body;
      const { accessToken, refreshToken } = await authService.login(email, password);
      // res.cookie only adds a Set-Cookie header; it is sent with the response below
      res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions);
      res.status(200).json({ token: accessToken });
    } catch (error) {
      handleError(res, error, 'Error logging in');
    }
  };

  /**
   * @openapi
   * /auth/me:
   *   get:
   *     summary: Get the logged-in user
   *     tags:
   *       - Auth
   *     responses:
   *       200:
   *         description: The user the access token belongs to
   *         content:
   *           application/json:
   *             schema:
   *               $ref: '#/components/schemas/User'
   *       401:
   *         description: Missing, invalid or expired access token
   */
  me = async (req: Request, res: Response): Promise<void> => {
    try {
      // req.user was set by authenticateJWT
      const user = await authService.getUserById(req.user!.sub);
      res.status(200).json(user);
    } catch (error) {
      handleError(res, error, 'Error fetching user');
    }
  };

  /**
   * @openapi
   * /auth/refresh:
   *   post:
   *     summary: Get a new access token using the refreshToken cookie
   *     description: Needs no Bearer token. The refresh token is rotated, so a new cookie is set each time and the old one stops working.
   *     tags:
   *       - Auth
   *     security: []
   *     responses:
   *       200:
   *         description: Returns { token } and sets a new refreshToken cookie
   *       401:
   *         description: Missing, invalid or expired refresh token (the cookie is cleared)
   */
  refresh = async (req: Request, res: Response): Promise<void> => {
    const oldToken = req.cookies?.[REFRESH_COOKIE];
    if (!oldToken) {
      res.status(401).json({ message: 'No refresh token' });
      return;
    }
    try {
      const { accessToken, refreshToken } = await authService.refresh(oldToken);
      res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions);
      res.status(200).json({ token: accessToken });
    } catch (error) {
      // The cookie is no good, so tell the browser to delete it
      res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
      handleError(res, error, 'Error refreshing token');
    }
  };

  /**
   * @openapi
   * /auth/logout:
   *   post:
   *     summary: Log out and revoke the refresh token
   *     description: Needs no Bearer token; uses the refreshToken cookie. Deletes the token on the server and clears the cookie.
   *     tags:
   *       - Auth
   *     security: []
   *     responses:
   *       204:
   *         description: Logged out (also returned if already logged out)
   */
  logout = async (req: Request, res: Response): Promise<void> => {
    try {
      const token = req.cookies?.[REFRESH_COOKIE];
      if (token) await authService.logout(token);
      res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
      res.sendStatus(204);
    } catch (error) {
      handleError(res, error, 'Error logging out');
    }
  };
}
