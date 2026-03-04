import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User, IUser, UserRole } from '../models/User';
import { logger } from '../utils/logger';

export interface AuthRequest extends Request {
    user?: IUser;
}

export const authenticate = async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            res.status(401).json({ error: 'No token provided' });
            return;
        }

        const token = authHeader.substring(7);

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET || 'mock_jwt_secret') as {
                userId: string;
                role: UserRole;
            };

            const user = await User.findOne({ userId: decoded.userId });

            if (!user) {
                res.status(401).json({ error: 'User not found' });
                return;
            }

            if (!user.verified) {
                res.status(403).json({ error: 'Account not verified' });
                return;
            }

            if (user.lockUntil && user.lockUntil > new Date()) {
                res.status(403).json({ error: 'Account is temporarily locked. Please try again later.' });
                return;
            }

            req.user = user;
            next();
        } catch (error: any) {
            if (error.name === 'TokenExpiredError') {
                res.status(401).json({ error: 'Token expired' });
                return;
            }
            res.status(401).json({ error: 'Invalid token' });
            return;
        }
    } catch (error: any) {
        logger.error('Authentication error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const authorize = (...roles: UserRole[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction): void => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }

        if (!roles.includes(req.user.role)) {
            res.status(403).json({
                error: 'Insufficient permissions',
                required: roles,
                current: req.user.role,
            });
            return;
        }

        next();
    };
};

export const generateAccessToken = (userId: string, role: UserRole): string => {
    return jwt.sign({ userId, role }, process.env.JWT_SECRET || 'mock_jwt_secret', {
        expiresIn: (process.env.JWT_ACCESS_EXPIRY || '15m') as any,
    });
};

export const generateRefreshToken = (userId: string, role: UserRole): string => {
    return jwt.sign({ userId, role }, process.env.JWT_REFRESH_SECRET || 'mock_refresh_secret', {
        expiresIn: (process.env.JWT_REFRESH_EXPIRY || '7d') as any,
    });
};

export const verifyRefreshToken = (token: string): { userId: string; role: UserRole } | null => {
    try {
        const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET || 'mock_refresh_secret') as {
            userId: string;
            role: UserRole;
        };
        return decoded;
    } catch (error) {
        return null;
    }
};
