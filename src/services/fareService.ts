import { PassType } from '../models/Pass';
import { IRoute } from '../models/Route';
import { ScanLog } from '../models/ScanLog';
import { logger } from '../utils/logger';
import { GovernmentSettings } from '../models/GovernmentSettings';

export interface FareCalculationInput {
    baseFare: number;
    distance: number;
    passengerType?: 'regular' | 'student' | 'senior';
    isPeakHour?: boolean;
    route?: IRoute;
    userId?: string;
    passType?: PassType;
}

export interface FareCalculationResult {
    originalFare: number;
    finalFare: number;
    discountApplied: number;
    isTransfer: boolean;
    breakdown: {
        baseFare: number;
        distanceCharge: number;
        peakHourSurcharge: number;
        discount: number;
    };
}

export class FareService {
    private static PEAK_HOURS = [
        { start: 7, end: 9 },
        { start: 17, end: 19 },
    ];

    private static isPeakHour(): boolean {
        const now = new Date();
        const hour = now.getHours();

        return this.PEAK_HOURS.some(
            (period) => hour >= period.start && hour < period.end
        );
    }

    private static async checkForTransfer(
        userId: string,
        transferWindowMinutes: number = 60
    ): Promise<boolean> {
        try {
            const windowStart = new Date();
            windowStart.setMinutes(windowStart.getMinutes() - transferWindowMinutes);

            const recentScan = await ScanLog.findOne({
                userId,
                status: 'success',
                timestamp: { $gte: windowStart },
            }).sort({ timestamp: -1 });

            return !!recentScan;
        } catch (error) {
            logger.error('Error checking for transfer:', error);
            return false;
        }
    }

    static async calculateFare(
        input: FareCalculationInput
    ): Promise<FareCalculationResult> {
        const {
            baseFare,
            distance,
            passengerType = 'regular',
            route,
            userId,
            passType,
        } = input;

        // If monthly/yearly pass, fare is 0 (unlimited)
        if (passType === PassType.MONTHLY || passType === PassType.YEARLY) {
            return {
                originalFare: 0,
                finalFare: 0,
                discountApplied: 0,
                isTransfer: false,
                breakdown: {
                    baseFare: 0,
                    distanceCharge: 0,
                    peakHourSurcharge: 0,
                    discount: 0,
                },
            };
        }

        // Initialize Government Settings
        const settings = await GovernmentSettings.findOne().sort({ createdAt: -1 });
        const globalMultiplier = settings?.globalFareMultiplier || 1.0;
        const taxRate = settings?.taxRate || 0.13;

        // Calculate distance-based charge (with global multiplier)
        const distanceCharge = (baseFare * (distance / 10)) * globalMultiplier;

        // Calculate peak hour surcharge
        const isPeak = this.isPeakHour();
        const peakMultiplier = isPeak
            ? (route?.fareRules?.peakHourMultiplier || 1.2)
            : 1;
        const peakHourSurcharge = isPeak
            ? (baseFare + distanceCharge) * (peakMultiplier - 1)
            : 0;

        // Calculate base total
        let fare = (baseFare + distanceCharge + peakHourSurcharge) * globalMultiplier;
        const originalFare = fare;

        // Apply passenger type discount (with subsidy from government if applicable)
        let discount = 0;
        const studentDiscount = route?.fareRules?.studentDiscount || settings?.subsidyPercentage || 0.2;
        const seniorDiscount = route?.fareRules?.seniorDiscount || settings?.subsidyPercentage || 0.3;

        if (passengerType === 'student') {
            discount = fare * studentDiscount;
        } else if (passengerType === 'senior') {
            discount = fare * seniorDiscount;
        }

        // Check for transfer discount
        let isTransfer = false;
        if (userId && route) {
            isTransfer = await this.checkForTransfer(
                userId,
                route.fareRules?.transferWindowMinutes || 60
            );
            if (isTransfer) {
                const transferDiscount = fare * (route.fareRules?.transferDiscount || 0.15);
                discount += transferDiscount;
            }
        }

        fare -= discount;

        // Add Tax
        const taxAmount = fare * taxRate;
        fare += taxAmount;

        // Ensure minimum fare
        fare = Math.max(fare, baseFare * 0.5);

        return {
            originalFare: Math.round(originalFare * 100) / 100,
            finalFare: Math.round(fare * 100) / 100,
            discountApplied: Math.round(discount * 100) / 100,
            isTransfer,
            breakdown: {
                baseFare,
                distanceCharge: Math.round(distanceCharge * 100) / 100,
                peakHourSurcharge: Math.round(peakHourSurcharge * 100) / 100,
                discount: Math.round(discount * 100) / 100,
            },
        };
    }


    static async getMinimumFare(_routeId?: string): Promise<number> {
        // Default minimum fare is 20
        return 20;
    }
}
