import mongoose, { Document, Schema } from 'mongoose';

export interface IGovernmentSettings extends Document {
    systemStatus: 'normal' | 'emergency' | 'maintenance';
    taxRate: number;
    subsidyPercentage: number;
    globalFareMultiplier: number;
    emergencyMessage?: string;
    lastUpdatedBy: string;
    updatedAt: Date;
}

const governmentSettingsSchema = new Schema<IGovernmentSettings>(
    {
        systemStatus: {
            type: String,
            enum: ['normal', 'emergency', 'maintenance'],
            default: 'normal',
        },
        taxRate: {
            type: Number,
            default: 0.13, // 13% VAT example
        },
        subsidyPercentage: {
            type: Number,
            default: 0.20, // 20% subsidy for students/seniors
        },
        globalFareMultiplier: {
            type: Number,
            default: 1.0,
        },
        emergencyMessage: String,
        lastUpdatedBy: {
            type: String,
            ref: 'User',
        },
    },
    {
        timestamps: true,
    }
);

export const GovernmentSettings = mongoose.model<IGovernmentSettings>('GovernmentSettings', governmentSettingsSchema);
