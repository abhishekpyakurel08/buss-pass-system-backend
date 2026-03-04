import { Router } from 'express';
import passport from '../config/passport';
import {
    register,
    verifyOTPController,
    login,
    googleCallback,
    refreshAccessToken,
    resendOTP,
    getProfile,
    updateProfile,
    logout,
} from '../controllers/authController';
import { authenticate } from '../middleware/auth';

const router = Router();

// Email/Password Authentication
router.post('/register', register as any);
router.post('/verify-otp', verifyOTPController as any);
router.post('/login', login as any);
router.post('/resend-otp', resendOTP as any);

// Token Management
router.post('/refresh-token', refreshAccessToken as any);

// Google OAuth
router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
router.get('/google/callback', passport.authenticate('google', { session: false, failureRedirect: '/login' }), googleCallback as any);

// Profile
router.get('/profile', authenticate as any, getProfile as any);
router.put('/profile', authenticate as any, updateProfile as any);
router.post('/logout', authenticate as any, logout as any);

export default router;
