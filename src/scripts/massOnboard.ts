import mongoose from 'mongoose';
import { User, UserRole } from '../models/User';
import { Pass, PassStatus, PassType } from '../models/Pass';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import dotenv from 'dotenv';

dotenv.config();

const ONBOARDING_COUNT = parseInt(process.env.ONBOARDING_COUNT || '1000', 10);

const onboardUsers = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/buspass');
        logger.info(`🚀 Starting Mass Onboarding for ${ONBOARDING_COUNT} users...`);

        const start = Date.now();
        let successCount = 0;

        // Process in batches of 100 for memory efficiency
        const batchSize = 100;
        for (let i = 0; i < ONBOARDING_COUNT; i += batchSize) {
            const batchPromises = [];
            const currentBatchSize = Math.min(batchSize, ONBOARDING_COUNT - i);

            for (let j = 0; j < currentBatchSize; j++) {
                batchPromises.push((async () => {
                    const index = i + j;
                    const userId = `U-${uuidv4().slice(0, 8)}`;
                    const email = `passenger${index}@example.com`;

                    // Create User
                    const user = await User.create({
                        userId,
                        email,
                        fullname: {
                            firstName: 'Passenger',
                            lastName: `${index}`
                        },
                        phone: `980${Math.floor(1000000 + Math.random() * 9000000)}`,
                        role: UserRole.PASSENGER,
                        verified: true,
                        balance: 0 // Balance resides in the Pass
                    });

                    // Create Pass for User
                    const passId = `P-${uuidv4().slice(0, 8)}`;
                    await Pass.create({
                        passId,
                        userId: user.userId,
                        nfcId: `NFC-${uuidv4().slice(0, 12).toUpperCase()}`,
                        type: PassType.MONTHLY,
                        status: PassStatus.ACTIVE,
                        balance: Math.floor(Math.random() * 1000) + 100, // NPR 100-1100
                        expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
                        qrCode: `QR-${uuidv4()}`,
                        purchaseDate: new Date(),
                        metadata: {
                            isUnlimited: false
                        }
                    });

                    successCount++;
                })());
            }

            await Promise.all(batchPromises);
            logger.info(`Progress: ${i + currentBatchSize}/${ONBOARDING_COUNT}`);
        }

        const end = Date.now();
        logger.info(`✅ Mass Onboarding Complete!`);
        logger.info(`Total Onboarded: ${successCount}`);
        logger.info(`Time Taken: ${(end - start) / 1000}s`);

        process.exit(0);
    } catch (error) {
        logger.error('Mass onboarding failed:', error);
        process.exit(1);
    }
};

onboardUsers();
