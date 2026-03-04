import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as JwtStrategy, ExtractJwt } from 'passport-jwt';
import { User } from '../models/User';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

// Google OAuth Strategy
passport.use(
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID || 'mock_client_id',
            clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'mock_client_secret',
            callbackURL: process.env.GOOGLE_CALLBACK_URL || '/api/v1/auth/google/callback',
        },
        async (_accessToken, _refreshToken, profile, done) => {
            try {
                const email = profile.emails?.[0]?.value;
                if (!email) {
                    return done(new Error('No email found in Google profile'), undefined);
                }

                // Check if user exists
                let user = await User.findOne({ email });

                if (user) {
                    // Update Google ID if not set
                    if (!user.googleId) {
                        user.googleId = profile.id;
                        user.verified = true;
                        await user.save();
                    }
                } else {
                    // Create new user
                    user = await User.create({
                        userId: `USER-${uuidv4()}`,
                        email,
                        fullName: profile.displayName || 'User',
                        googleId: profile.id,
                        isVerified: true,
                        role: 'passenger',
                    });
                    logger.info(`New user created via Google OAuth: ${email}`);
                }

                return done(null, user);
            } catch (error: any) {
                logger.error('Google OAuth error:', error);
                return done(error, undefined);
            }
        }
    )
);

// JWT Strategy
passport.use(
    new JwtStrategy(
        {
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            secretOrKey: process.env.JWT_SECRET || 'mock_jwt_secret',
        },
        async (jwtPayload, done) => {
            try {
                const user = await User.findOne({ userId: jwtPayload.userId });
                if (user) {
                    return done(null, user);
                }
                return done(null, false);
            } catch (error) {
                return done(error, false);
            }
        }
    )
);

// Serialize user
passport.serializeUser((user: any, done) => {
    done(null, user.userId);
});

// Deserialize user
passport.deserializeUser(async (userId: string, done) => {
    try {
        const user = await User.findOne({ userId });
        done(null, user);
    } catch (error) {
        done(error, null);
    }
});

export default passport;
