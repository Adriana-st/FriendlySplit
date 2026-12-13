import { Request, Response, NextFunction } from 'express';
import { AuthService, TokenPayload } from '../services/auth';

// Tell TypeScript that a Request can now carry the decoded token (set below, read by controllers)
declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

const authService = new AuthService();

// Protects a route: only lets the request through if it has a valid access token.
// Expects the header:  Authorization: Bearer <token>
export const authenticateJWT = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.split(' ')[1]; // "Bearer abc.def.ghi" -> "abc.def.ghi"
  try {
    // throws if the signature is wrong or the token has expired
    req.user = authService.verifyToken(token);
    next();
  } catch {
    // The Angular interceptor sees this 401 and tries /auth/refresh
    res.status(401).json({ message: 'Invalid or expired token' });
  }
};
