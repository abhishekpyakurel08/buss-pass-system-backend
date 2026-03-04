import mongoose, { Document, Schema } from 'mongoose';

export enum AlertType {
    ARRIVAL = 'arrival',
    MISSED = 'missed',
    DELAY = 'delay',
}

export enum SubscriptionStatus {
    ACTIVE = 'active',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
}

export interface IAlertSubscription extends Document {
    subscriptionId: string;
    userId: string;
    busId: string;
    stopId: string;
    routeId: string;
    alertType: AlertType[];
    status: SubscriptionStatus;
    notifiedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const alertSubscriptionSchema = new Schema<IAlertSubscription>(
    {
        subscriptionId: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },
        userId: {
            type: String,
            required: true,
            ref: 'User',
            index: true,
        },
        busId: {
            type: String,
            required: true,
            ref: 'Bus',
        },
        stopId: {
            type: String,
            required: true,
        },
        routeId: {
            type: String,
            required: true,
            ref: 'Route',
        },
        alertType: {
            type: [String],
            enum: Object.values(AlertType),
            default: [AlertType.ARRIVAL, AlertType.MISSED],
        },
        status: {
            type: String,
            enum: Object.values(SubscriptionStatus),
            default: SubscriptionStatus.ACTIVE,
            index: true,
        },
        notifiedAt: Date,
    },
    {
        timestamps: true,
    }
);

// Virtuals for population
alertSubscriptionSchema.virtual('user', {
    ref: 'User',
    localField: 'userId',
    foreignField: 'userId',
    justOne: true,
});

alertSubscriptionSchema.virtual('bus', {
    ref: 'Bus',
    localField: 'busId',
    foreignField: 'busId',
    justOne: true,
});

alertSubscriptionSchema.virtual('route', {
    ref: 'Route',
    localField: 'routeId',
    foreignField: 'routeId',
    justOne: true,
});

alertSubscriptionSchema.set('toJSON', { virtuals: true });
alertSubscriptionSchema.set('toObject', { virtuals: true });

export const AlertSubscription = mongoose.model<IAlertSubscription>('AlertSubscription', alertSubscriptionSchema);
