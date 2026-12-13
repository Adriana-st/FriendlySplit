import express, { Application, Request, Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import tripRoutes from './routes/trips';
import authRoutes from './routes/auth';
import { logger } from "./middleware/logging.middleware";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { env } from "./config/env";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";
import cors from "cors";
import cookieParser from "cookie-parser";
import { authenticateJWT } from "./middleware/auth.middleware";

export const app: Application = express();
app.use(logger);
// Only the Angular app may call this API from a browser.
// Cookies count as credentials, so the origin must be named exactly (not *).
app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(helmet());                        // secure HTTP headers
app.use(express.json({ limit: '10kb' })); // refuse huge request bodies
app.use(cookieParser());                  // fills req.cookies, needed by /auth/refresh and /auth/logout

// Limit how often one client can call the API (switched off while testing)
if (env.nodeEnv !== 'test') {
    app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 500 }));
}

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api-docs.json', (_req: Request, res: Response) => {
    res.json(swaggerSpec);
});

app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.json({
        status: 'ok',
        database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
    });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/trips', authenticateJWT, tripRoutes); // every trip route needs a valid access token

app.use(notFoundHandler);
app.use(errorHandler);