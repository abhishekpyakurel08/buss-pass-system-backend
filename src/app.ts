import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import mongoSanitize from 'express-mongo-sanitize';
import rateLimit from 'express-rate-limit';
import passport from './config/passport';
import { morganStream } from './utils/logger';
import { errorMiddleware } from './utils/errors';
import mongoose from 'mongoose';
import { redisClient } from './config/redis';

// Routes
import authRoutes from './routes/auth.routes';
import passRoutes from './routes/pass.routes';
import scanRoutes from './routes/scan.routes';
import paymentRoutes from './routes/payment.routes';
import busRoutes from './routes/bus.routes';
import routeRoutes from './routes/route.routes';
import adminRoutes from './routes/admin.routes';
import alertRoutes from './routes/alert.routes';
import governmentRoutes from './routes/government.routes';

import { checkSystemStatus } from './middleware/systemStatus';

const app: Application = express();

// Security middleware - Hardened
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'", "https://api.resend.com"],
        },
    },
    referrerPolicy: { policy: 'same-origin' },
}));
app.use(mongoSanitize());

// CORS configuration
const corsOptions = {
    origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
    credentials: true,
    optionsSuccessStatus: 200,
};
app.use(cors(corsOptions));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression
app.use(compression());

// Logging
if (process.env.NODE_ENV === 'development') {
    app.use(morgan('dev'));
} else {
    app.use(morgan('combined', { stream: morganStream }));
}

// Rate limiting (Headless scalability)
const limiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
    message: { error: 'Too many requests.', message: 'Please slow down and try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

app.use('/api/', limiter);

// Passport initialization
app.use(passport.initialize());

// Detailed Health Check
app.get('/health', async (_req: Request, res: Response) => {
    const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    let redisStatus = 'disconnected';
    try {
        const pong = await redisClient.ping();
        if (pong === 'PONG') redisStatus = 'connected';
    } catch (e) { }

    const isHealthy = dbStatus === 'connected' && redisStatus === 'connected';

    res.status(isHealthy ? 200 : 503).json({
        status: isHealthy ? 'UP' : 'DEGRADED',
        timestamp: new Date().toISOString(),
        services: {
            database: dbStatus,
            redis: redisStatus,
            storage: 'OK'
        },
        uptime: process.uptime(),
        environment: process.env.NODE_ENV,
    });
});

// API Routes
const API_VERSION = process.env.API_VERSION || 'v1';

app.use(`/api/${API_VERSION}/auth`, authRoutes);

// Apply system status check to all transactional/operational routes
app.use(`/api/${API_VERSION}/pass`, checkSystemStatus as any, passRoutes);
app.use(`/api/${API_VERSION}/scan`, checkSystemStatus as any, scanRoutes);
app.use(`/api/${API_VERSION}/payment`, checkSystemStatus as any, paymentRoutes);
app.use(`/api/${API_VERSION}/buses`, checkSystemStatus as any, busRoutes);
app.use(`/api/${API_VERSION}/routes`, checkSystemStatus as any, routeRoutes);
app.use(`/api/${API_VERSION}/alerts`, checkSystemStatus as any, alertRoutes);

app.use(`/api/${API_VERSION}/admin`, adminRoutes);
app.use(`/api/${API_VERSION}/government`, governmentRoutes);

// Root endpoint
app.get('/', (_req: Request, res: Response) => {
    res.json({
        message: 'Smart Bus Pass System API',
        version: API_VERSION,
        documentation: '/api/docs',
    });
});

// 404 handler
app.use((_req: Request, res: Response) => {
    res.status(404).json({
        error: 'Not Found',
        message: `Route ${_req.method} ${_req.path} not found`,
    });
});

// Global error handler (Robust & Secure)
app.use(errorMiddleware);

export default app;
