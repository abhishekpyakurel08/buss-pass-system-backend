import { Response } from 'express';
import { logger } from './logger';

export class ApiError extends Error {
    constructor(
        public statusCode: number,
        public message: string,
        public isOperational = true,
        public stack = ''
    ) {
        super(message);
        if (stack) {
            this.stack = stack;
        } else {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}

/**
 * Robust Transaction Helper
 * Ensures atomicity for financial operations
 */
import mongoose from 'mongoose';

export const withTransaction = async <T>(
    fn: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
        const result = await fn(session);
        await session.commitTransaction();
        return result;
    } catch (error) {
        await session.abortTransaction();
        throw error;
    } finally {
        session.endSession();
    }
};

/**
 * Centralized Error Converter
 */
export const errorMiddleware = (err: any, _req: any, res: Response, _next: any) => {
    let { statusCode, message } = err;

    if (process.env.NODE_ENV === 'production' && !err.isOperational) {
        statusCode = 500;
        message = 'Internal Server Error';
    }

    res.locals.errorMessage = err.message;

    const response = {
        code: statusCode,
        message,
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    };

    if (statusCode >= 500) {
        logger.error(err);
    }

    res.status(statusCode).send(response);
};
