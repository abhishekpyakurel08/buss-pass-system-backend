import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { User, UserRole } from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { generateOTP, verifyOTP } from '../utils/otpGenerator';
import { sendOTPEmail } from '../utils/emailService';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../middleware/auth';
import { logger } from '../utils/logger';
import { cacheHelper } from '../config/redis';

export const register = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { email, password, fullName, phone, role, licenseNumber, vehicleNumber } = req.body;

        // Validate required fields
        if (!email || !password || !fullName || !phone) {
            res.status(400).json({ error: 'Email, password, full name, and phone are required' });
            return;
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email: email.toLowerCase() });
        if (existingUser) {
            res.status(409).json({ error: 'User with this email already exists' });
            return;
        }

        // Split fullName into first/last
        const names = fullName.trim().split(' ');
        const firstName = names[0];
        const lastName = names.slice(1).join(' ') || '';

        // Generate OTP for verification (using resetOtp field temporarily for initial verification)
        const { otp, expiry } = generateOTP();

        // Create user
        const userId = `USER-${uuidv4()}`;
        const user = await User.create({
            userId,
            email: email.toLowerCase(),
            password,
            fullname: { firstName, lastName },
            phone,
            role: role || UserRole.PASSENGER,
            verified: false,
            resetOtp: otp,
            resetOtpExpiry: expiry,
        });

        // Create specific profile based on role
        const { PassengerProfile } = await import('../models/PassengerProfile');
        const { DriverProfile } = await import('../models/DriverProfile');

        if (user.role === UserRole.PASSENGER) {
            await PassengerProfile.create({ userId: user._id });
        } else if (user.role === UserRole.DRIVER) {
            if (!licenseNumber) {
                // In production, might want to rollback user creation here or validate before
                // For now, allow partial creation but warn is better
            }
            await DriverProfile.create({
                userId: user._id,
                licenseNumber: licenseNumber || 'PENDING',
                vehicleNumber: vehicleNumber || '',
                assignedRoutes: []
            });
        }

        // Send OTP email
        await sendOTPEmail(email, otp, fullName);

        logger.info(`User registered: ${email}`);

        res.status(201).json({
            message: 'Registration successful. Please check your email for OTP verification.',
            userId: user.userId,
            email: user.email,
        });
    } catch (error: any) {
        logger.error('Registration error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
};

export const verifyOTPController = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { email, otp } = req.body;

        if (!email || !otp) {
            res.status(400).json({ error: 'Email and OTP are required' });
            return;
        }

        const user = await User.findOne({ email: email.toLowerCase() }).select('+resetOtp +resetOtpExpiry');

        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        if (user.verified) {
            res.status(400).json({ error: 'Account already verified' });
            return;
        }

        if (!user.resetOtp || !user.resetOtpExpiry) {
            res.status(400).json({ error: 'No OTP found. Please request a new one.' });
            return;
        }

        const isValid = verifyOTP(otp, user.resetOtp, user.resetOtpExpiry);

        if (!isValid) {
            res.status(400).json({ error: 'Invalid or expired OTP' });
            return;
        }

        // Verify user
        user.verified = true;
        user.resetOtp = undefined;
        user.resetOtpExpiry = undefined;
        await user.save();

        // Generate tokens
        const accessToken = generateAccessToken(user.userId, user.role);
        const refreshToken = generateRefreshToken(user.userId, user.role);

        logger.info(`User verified: ${email}`);

        res.status(200).json({
            message: 'Account verified successfully',
            accessToken,
            refreshToken,
            user: {
                userId: user.userId,
                email: user.email,
                fullName: user.fullName, // Virtual
                role: user.role,
            },
        });
    } catch (error: any) {
        logger.error('OTP verification error:', error);
        res.status(500).json({ error: 'Verification failed' });
    }
};

export const login = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            res.status(400).json({ error: 'Email and password are required' });
            return;
        }

        const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

        if (!user) {
            res.status(401).json({ error: 'Invalid credentials' });
            return;
        }

        if (!user.verified) {
            res.status(403).json({ error: 'Account not verified. Please verify your email.' });
            return;
        }

        const isPasswordValid = await user.comparePassword(password);

        if (!isPasswordValid) {
            res.status(401).json({ error: 'Invalid credentials' });
            return;
        }

        // Generate tokens
        const accessToken = generateAccessToken(user.userId, user.role);
        const refreshToken = generateRefreshToken(user.userId, user.role);

        // Cache user session
        await cacheHelper.set(`session:${user.userId}`, { userId: user.userId, role: user.role }, 7 * 24 * 60 * 60);

        logger.info(`User logged in: ${email}`);

        res.status(200).json({
            message: 'Login successful',
            accessToken,
            refreshToken,
            user: {
                userId: user.userId,
                email: user.email,
                fullName: user.fullName,
                role: user.role,
            },
        });
    } catch (error: any) {
        logger.error('Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
};

export const googleCallback = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user;

        if (!user) {
            res.redirect(`${process.env.FRONTEND_URL}/login?error=authentication_failed`);
            return;
        }

        const accessToken = generateAccessToken(user.userId, user.role);
        const refreshToken = generateRefreshToken(user.userId, user.role);

        // Redirect to frontend with tokens
        res.redirect(
            `${process.env.FRONTEND_URL}/auth/callback?accessToken=${accessToken}&refreshToken=${refreshToken}`
        );
    } catch (error: any) {
        logger.error('Google callback error:', error);
        res.redirect(`${process.env.FRONTEND_URL}/login?error=authentication_failed`);
    }
};

export const refreshAccessToken = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { refreshToken } = req.body;

        if (!refreshToken) {
            res.status(400).json({ error: 'Refresh token is required' });
            return;
        }

        const decoded = verifyRefreshToken(refreshToken);

        if (!decoded) {
            res.status(401).json({ error: 'Invalid refresh token' });
            return;
        }

        const user = await User.findOne({ userId: decoded.userId });

        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        const accessToken = generateAccessToken(user.userId, user.role);

        res.status(200).json({ accessToken });
    } catch (error: any) {
        logger.error('Token refresh error:', error);
        res.status(500).json({ error: 'Token refresh failed' });
    }
};

export const resendOTP = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { email } = req.body;

        if (!email) {
            res.status(400).json({ error: 'Email is required' });
            return;
        }

        const user = await User.findOne({ email: email.toLowerCase() });

        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        if (user.verified) {
            res.status(400).json({ error: 'Account already verified' });
            return;
        }

        // Generate new OTP
        const { otp, expiry } = generateOTP();
        user.resetOtp = otp;
        user.resetOtpExpiry = expiry;
        await user.save();

        // Send OTP email
        await sendOTPEmail(email, otp, user.fullName);

        logger.info(`OTP resent to: ${email}`);

        res.status(200).json({ message: 'OTP sent successfully' });
    } catch (error: any) {
        logger.error('Resend OTP error:', error);
        res.status(500).json({ error: 'Failed to resend OTP' });
    }
};

export const getProfile = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user;

        if (!user) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }

        res.status(200).json({
            user: {
                userId: user.userId,
                email: user.email,
                fullName: user.fullName, // Virtual
                phone: user.phone,
                role: user.role,
                verified: user.verified,
                createdAt: user.createdAt,
            },
        });
    } catch (error: any) {
        logger.error('Get profile error:', error);
        res.status(500).json({ error: 'Failed to get profile' });
    }
};

export const updateProfile = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user;
        if (!user) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }

        const { fullName, phone, defaultLocation } = req.body;
        const updates: any = {};

        if (fullName) {
            const names = fullName.trim().split(' ');
            updates.fullname = {
                firstName: names[0],
                lastName: names.slice(1).join(' ') || ''
            };
        }
        if (phone) updates.phone = phone;
        if (defaultLocation) updates.defaultLocation = defaultLocation;

        const updatedUser = await User.findOneAndUpdate(
            { userId: user.userId },
            { $set: updates },
            { new: true, runValidators: true }
        );

        // Update Role-Specific Profile
        const { PassengerProfile } = await import('../models/PassengerProfile');
        const { DriverProfile } = await import('../models/DriverProfile');

        let profileData: any = null;

        if (user.role === UserRole.PASSENGER) {
            const { preferences } = req.body;
            if (preferences) {
                profileData = await PassengerProfile.findOneAndUpdate(
                    { userId: user._id },
                    { $set: { preferences } },
                    { new: true }
                );
            }
        } else if (user.role === UserRole.DRIVER) {
            const { licenseNumber, vehicleNumber, yearsOfExperience } = req.body;
            const driverUpdates: any = {};
            if (licenseNumber) driverUpdates.licenseNumber = licenseNumber;
            if (vehicleNumber) driverUpdates.vehicleNumber = vehicleNumber;
            if (yearsOfExperience) driverUpdates.yearsOfExperience = yearsOfExperience;

            if (Object.keys(driverUpdates).length > 0) {
                profileData = await DriverProfile.findOneAndUpdate(
                    { userId: user._id },
                    { $set: driverUpdates },
                    { new: true }
                );
            }
        }

        res.status(200).json({
            message: 'Profile updated successfully',
            user: {
                userId: updatedUser?.userId,
                email: updatedUser?.email,
                fullName: updatedUser?.fullName,
                phone: updatedUser?.phone,
                role: updatedUser?.role,
                verified: updatedUser?.verified,
                createdAt: updatedUser?.createdAt,
            },
            roleProfile: profileData
        });
    } catch (error: any) {
        logger.error('Update profile error:', error);
        res.status(500).json({ error: 'Failed to update profile' });
    }
};

export const logout = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user;
        if (user) {
            await cacheHelper.del(`session:${user.userId}`);
        }
        // In a real implementation with blacklisting, we would blacklist the refresh token here.
        // For now, we trust the client to discard tokens and we clear the redis session.

        res.status(200).json({ message: 'Logged out successfully' });
    } catch (error: any) {
        logger.error('Logout error:', error);
        res.status(500).json({ error: 'Logout failed' });
    }
};
