import { Router } from 'express';
import { AuthController } from '../controllers/auth';
import { validate } from '../middleware/validate.middleware';
import { authenticateJWT } from '../middleware/auth.middleware';
import { loginZSchema, registerZSchema } from '../models/users';

const router = Router();
const authController = new AuthController();

router.post('/register', validate(registerZSchema), authController.register);
router.post('/login', validate(loginZSchema), authController.login);
router.get('/me', authenticateJWT, authController.me);
// called when the access token has expired, so the cookie proves who you are
router.post('/refresh', authController.refresh);
// must work even if the access token has expired; it uses the cookie too
router.post('/logout', authController.logout);

export default router;
