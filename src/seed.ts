import mongoose, { Types } from 'mongoose';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { User, UserRole } from './models/User';
import { Pass, PassType, PassStatus } from './models/Pass';
import { Bus, BusStatus } from './models/Bus';
import { Route } from './models/Route';
import { Transaction, TransactionType, TransactionStatus, PaymentMethod } from './models/Transaction';
import { ScanLog, ScanMethod } from './models/ScanLog';
import { PassengerProfile } from './models/PassengerProfile';
import { DriverProfile } from './models/DriverProfile';
import { AdminProfile } from './models/AdminProfile';

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/smart-bus-pass';

const seed = async () => {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('Connected to MongoDB');

        // Clear existing data
        await Promise.all([
            User.deleteMany({}),
            Pass.deleteMany({}),
            Bus.deleteMany({}),
            Route.deleteMany({}),
            Transaction.deleteMany({}),
            ScanLog.deleteMany({}),
            PassengerProfile.deleteMany({}),
            DriverProfile.deleteMany({}),
            AdminProfile.deleteMany({}),
        ]);
        console.log('Cleared existing data');

        // Create Admin
        await User.create({
            userId: `USER-${uuidv4()}`,
            email: 'admin@smartbuspass.com',
            password: 'Admin@123456',
            fullName: 'System Admin',
            role: UserRole.ADMIN,
            isVerified: true,
        });
        await AdminProfile.create({ userId: (await User.findOne({ email: 'admin@smartbuspass.com' }))?._id });

        // Create Government Official
        await User.create({
            userId: `USER-${uuidv4()}`,
            email: 'government@gov.np',
            password: 'Gov@123456',
            fullName: 'Ministry of Transport',
            role: UserRole.GOVERNMENT,
            isVerified: true,
        });

        // Initialize Government Settings
        const { GovernmentSettings } = await import('./models/GovernmentSettings');
        await GovernmentSettings.create({
            systemStatus: 'normal',
            taxRate: 0.13,
            subsidyPercentage: 0.20,
            globalFareMultiplier: 1.0,
        });

        // Create Drivers
        const drivers = [];
        for (let i = 1; i <= 5; i++) {
            const driver = await User.create({
                userId: `USER-${uuidv4()}`,
                email: `driver${i}@example.com`,
                password: 'Driver@123456',
                fullName: `Driver ${i}`,
                role: UserRole.DRIVER,
                isVerified: true,
            });
            await DriverProfile.create({
                userId: driver._id,
                licenseNumber: `LIC-${10000 + i}`,
                vehicleNumber: `BA ${i} PA ${1000 + i}`,
                assignedRoutes: [],
                yearsOfExperience: 2 + i
            });
            drivers.push(driver);
        }

        // Create Routes
        const routes = [];
        for (let i = 1; i <= 3; i++) {
            const route = await Route.create({
                routeId: `ROUTE-${uuidv4()}`,
                routeName: `Route ${i}`,
                routeNumber: `R${i}00`,
                startPoint: { name: 'Start Station', location: { type: 'Point', coordinates: [85.3, 27.7] } },
                endPoint: { name: 'End Station', location: { type: 'Point', coordinates: [85.4, 27.8] } },
                baseFare: 20,
                distanceKm: 15,
                estimatedDuration: 45,
                stops: [
                    { stopId: `STOP-${uuidv4().substring(0, 8)}`, name: 'Stop 1', location: { type: 'Point', coordinates: [85.31, 27.71] }, order: 1 },
                    { stopId: `STOP-${uuidv4().substring(0, 8)}`, name: 'Stop 2', location: { type: 'Point', coordinates: [85.35, 27.75] }, order: 2 }
                ],
                isActive: true,
            });
            routes.push(route);
        }

        // Create Buses
        const buses = [];
        for (let i = 1; i <= 5; i++) {
            const bus = await Bus.create({
                busId: `BUS-${uuidv4()}`,
                busNumber: `BA ${i} PA ${1000 + i}`,
                capacity: 40,
                status: BusStatus.ACTIVE,
                routeId: routes[i % routes.length]._id as Types.ObjectId,
                driverId: drivers[i % drivers.length].userId,
                currentLocation: { type: 'Point', coordinates: [85.32, 27.71] },
            });
            buses.push(bus);
        }

        // Create Passengers and 6 months of data
        const passengers = [];
        for (let i = 1; i <= 20; i++) {
            const passenger = await User.create({
                userId: `USER-${uuidv4()}`,
                email: `user${i}@example.com`,
                password: 'User@123456',
                fullName: `Passenger ${i}`,
                role: UserRole.PASSENGER,
                isVerified: true,
                createdAt: new Date(Date.now() - Math.random() * 180 * 24 * 60 * 60 * 1000), // Random date in last 6 months
            });
            await PassengerProfile.create({
                userId: passenger._id,
                preferences: { notifications: true }
            });
            passengers.push(passenger);

            // Create a pass for each passenger
            const pass = await Pass.create({
                passId: `PASS-${uuidv4().substring(0, 8).toUpperCase()}`,
                userId: passenger.userId,
                type: PassType.MONTHLY,
                status: PassStatus.ACTIVE,
                balance: 500 + Math.random() * 1000,
                expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                qrCode: 'seeded_qr_code',
            });

            // Generate transactions and scans for the last 6 months
            for (let m = 0; m < 6; m++) {
                const monthDate = new Date();
                monthDate.setMonth(monthDate.getMonth() - m);

                // 1-3 Recharges per month
                const recharges = 1 + Math.floor(Math.random() * 3);
                for (let r = 0; r < recharges; r++) {
                    const rechargeDate = new Date(monthDate);
                    rechargeDate.setDate(1 + Math.floor(Math.random() * 28));

                    await Transaction.create({
                        transactionId: `TXN-${uuidv4()}`,
                        userId: passenger.userId,
                        passId: pass.passId,
                        amount: 500 + Math.floor(Math.random() * 500),
                        type: TransactionType.RECHARGE,
                        balanceBefore: 0,
                        balanceAfter: 500,
                        status: TransactionStatus.SUCCESS,
                        paymentMethod: PaymentMethod.ESEWA,
                        timestamp: rechargeDate,
                    });
                }

                // 10-20 Scans per month
                const scans = 10 + Math.floor(Math.random() * 10);
                for (let s = 0; s < scans; s++) {
                    const scanDate = new Date(monthDate);
                    scanDate.setDate(1 + Math.floor(Math.random() * 28));

                    const fare = 20 + Math.floor(Math.random() * 30);

                    const currentBus = buses[Math.floor(Math.random() * buses.length)];
                    await ScanLog.create({
                        scanId: `SCAN-${uuidv4()}`,
                        passId: pass.passId,
                        userId: passenger.userId,
                        busId: currentBus._id as Types.ObjectId,
                        routeId: routes[Math.floor(Math.random() * routes.length)]._id as Types.ObjectId,
                        driverId: currentBus.driverId,
                        fareDeducted: fare,
                        balanceBefore: 100,
                        balanceAfter: 100 - fare,
                        method: Math.random() > 0.5 ? ScanMethod.QR : ScanMethod.NFC,
                        status: 'SUCCESS',
                        timestamp: scanDate,
                        location: { type: 'Point', coordinates: [85.32, 27.71] },
                    });

                    await Transaction.create({
                        transactionId: `TXN-${uuidv4()}`,
                        userId: passenger.userId,
                        passId: pass.passId,
                        amount: fare,
                        type: TransactionType.DEDUCTION,
                        balanceBefore: 100,
                        balanceAfter: 80,
                        status: TransactionStatus.SUCCESS,
                        paymentMethod: PaymentMethod.PASS_BALANCE,
                        timestamp: scanDate,
                    });
                }
            }
        }

        console.log('Seeding completed successfully');
        process.exit(0);
    } catch (error) {
        console.error('Seeding error:', error);
        process.exit(1);
    }
};

seed();
