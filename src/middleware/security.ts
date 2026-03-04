import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';
import { redisClient } from '../config/redis';

// Rate limiting with Redis
export const advancedRateLimit = (options: {
  windowMs: number;
  maxRequests: number;
  keyGenerator?: (req: Request) => string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}) => {
  const {
    windowMs,
    maxRequests,
    keyGenerator = (req) => req.ip || 'unknown',
    skipSuccessfulRequests = false,
    skipFailedRequests = false
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    const key = `rate_limit:${keyGenerator(req)}`;
    const current = await redisClient.get(key);
    const requests = current ? parseInt(current) : 0;

    if (requests >= maxRequests) {
      logger.warn(`Rate limit exceeded for ${key}: ${requests}/${maxRequests}`);
      return res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded. Try again in ${Math.ceil(windowMs / 1000)} seconds.`,
        retryAfter: Math.ceil(windowMs / 1000)
      });
    }

    // Increment counter
    await redisClient.setEx(key, Math.ceil(windowMs / 1000), String(requests + 1));

    // Add rate limit headers
    res.set({
      'X-RateLimit-Limit': maxRequests,
      'X-RateLimit-Remaining': Math.max(0, maxRequests - requests - 1),
      'X-RateLimit-Reset': new Date(Date.now() + windowMs).toISOString()
    });

    next();
  };
};

// IP-based security
export const ipWhitelist = (allowedIPs: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const clientIP = req.ip || req.connection.remoteAddress || 'unknown';
    
    if (allowedIPs.length > 0 && !allowedIPs.includes(clientIP)) {
      logger.warn(`Unauthorized IP access attempt: ${clientIP}`);
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Access denied from this IP address'
      });
    }

    next();
  };
};

// Request validation and sanitization
export const validateRequest = (schema: any) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const { error } = schema.validate(req.body);
    
    if (error) {
      logger.warn(`Request validation failed: ${error.details[0].message}`);
      return res.status(400).json({
        error: 'Validation Error',
        message: error.details[0].message,
        field: error.details[0].path[0]
      });
    }

    next();
  };
};

// CSRF protection
export const csrfProtection = (req: Request, res: Response, next: NextFunction) => {
  const csrfToken = req.get('X-CSRF-Token') || (req.body as any)?._csrf;
  const sessionToken = (req as any).session?.csrfToken;

  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    if (!csrfToken || csrfToken !== sessionToken) {
      logger.warn('CSRF token validation failed', {
        provided: csrfToken,
        expected: sessionToken,
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });
      return res.status(403).json({
        error: 'CSRF Token Invalid',
        message: 'Request rejected due to invalid CSRF token'
      });
    }
  }

  next();
};

// Content Security Policy
export const contentSecurityPolicy = (req: Request, res: Response, next: NextFunction) => {
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' https://api.resend.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ');

  res.set('Content-Security-Policy', csp);
  next();
};

// Request size limiting
export const requestSizeLimit = (maxSize: string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const contentLength = req.get('Content-Length');
    
    if (contentLength && parseInt(contentLength) > parseInt(maxSize)) {
      logger.warn(`Request size limit exceeded: ${contentLength} > ${maxSize}`);
      return res.status(413).json({
        error: 'Payload Too Large',
        message: `Request size exceeds maximum allowed size of ${maxSize}`
      });
    }

    next();
  };
};

// API Key authentication for external services
export const apiKeyAuth = (validKeys: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const apiKey = req.get('X-API-Key') || (req.query.api_key as string);
    
    if (!apiKey) {
      return res.status(401).json({
        error: 'API Key Required',
        message: 'API key is required for this endpoint'
      });
    }

    if (!validKeys.includes(apiKey)) {
      const maskedKey = typeof apiKey === 'string' ? apiKey.substring(0, 8) + '...' : 'invalid';
      logger.warn(`Invalid API key attempt: ${maskedKey}`);
      return res.status(401).json({
        error: 'Invalid API Key',
        message: 'The provided API key is invalid'
      });
    }

    next();
  };
};

// CORS with strict origin checking
export const strictCors = (allowedOrigins: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.get('Origin');
    
    if (!origin) {
      return next();
    }

    if (allowedOrigins.includes(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Credentials', 'true');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token');
    } else {
      logger.warn(`CORS violation: ${origin} not in allowed origins`);
      return res.status(403).json({
        error: 'CORS Error',
        message: 'Origin not allowed'
      });
    }

    next();
  };
};

// Security headers
export const securityHeaders = (req: Request, res: Response, next: NextFunction) => {
  // Prevent clickjacking
  res.set('X-Frame-Options', 'DENY');
  
  // Prevent MIME type sniffing
  res.set('X-Content-Type-Options', 'nosniff');
  
  // Enable XSS protection
  res.set('X-XSS-Protection', '1; mode=block');
  
  // Referrer policy
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  // Permissions policy
  res.set('Permissions-Policy', 
    'geolocation=(), microphone=(), camera=(), payment=(), usb=(), ' +
    'magnetometer=(), gyroscope=(), accelerometer=(), ambient-light-sensor=()'
  );
  
  // HSTS (in production)
  if (process.env.NODE_ENV === 'production') {
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }

  next();
};

// Request logging for security monitoring
export const securityLogger = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();
  
  // Log suspicious requests
  const suspiciousPatterns = [
    /\.\./,  // Path traversal
    /<script/i,  // XSS attempts
    /union.*select/i,  // SQL injection
    /javascript:/i,  // JavaScript protocol
  ];

  const isSuspicious = suspiciousPatterns.some(pattern => 
    pattern.test(req.url) || pattern.test(JSON.stringify(req.body))
  );

  if (isSuspicious) {
    logger.warn('Suspicious request detected', {
      ip: req.ip,
      url: req.url,
      method: req.method,
      userAgent: req.get('User-Agent'),
      body: req.body,
      timestamp: new Date().toISOString()
    });
  }

  // Log response for monitoring
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    
    if (res.statusCode >= 400) {
      logger.warn('HTTP Error Response', {
        ip: req.ip,
        url: req.url,
        method: req.method,
        statusCode: res.statusCode,
        duration,
        userAgent: req.get('User-Agent')
      });
    }
  });

  next();
};
