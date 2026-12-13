import { Request, Response, NextFunction } from 'express';
import { AuthService, TokenPayload } from '../services/auth';
import { TripModel } from '../models/trips';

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

// Ownership check: runs for every URL with a :tripId (the trip itself and its people, expenses, balances).
// authenticateJWT has already run, so req.user is the logged-in user.
export const requireOwnTrip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const trip = await TripModel.findById(req.params.tripId).lean();
  if (!trip) {
    res.status(404).json({ message: 'Trip not found' });
    return;
  }
  // owner is an ObjectId and sub is a string, so compare them as strings
  if (String(trip.owner) !== req.user!.sub) {
    res.status(403).json({ message: 'This trip belongs to another user' });
    return;
  }
  next();
};
