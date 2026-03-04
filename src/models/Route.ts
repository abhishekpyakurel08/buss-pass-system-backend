import { Schema, model, Document } from 'mongoose';

export interface IStop {
    lat: number;
    lng: number;
    name: string;
    stopId?: string; // For compatibility
}

export interface IRoute extends Document {
    name: string;
    stops: IStop[];
    distances: number[]; // Distances between consecutive stops
    baseFare: number;
    farePerKm: number;
    activeShiftTimes: string[];
    fareRules?: {
        peakHourMultiplier: number;
        studentDiscount: number;
        seniorDiscount: number;
        transferDiscount: number;
        transferWindowMinutes: number;
    };
}

const routeSchema = new Schema<IRoute>(
    {
        name: { type: String, required: true },
        stops: [
            {
                lat: { type: Number, required: true },
                lng: { type: Number, required: true },
                name: { type: String, required: true },
                stopId: { type: String },
            },
        ],
        distances: [Number],
        baseFare: { type: Number, required: true },
        farePerKm: { type: Number, required: true },
        activeShiftTimes: [String],
        fareRules: {
            peakHourMultiplier: { type: Number, default: 1.2 },
            studentDiscount: { type: Number, default: 0.2 },
            seniorDiscount: { type: Number, default: 0.3 },
            transferDiscount: { type: Number, default: 0.15 },
            transferWindowMinutes: { type: Number, default: 60 }
        }
    },
    { timestamps: true }
);

// Haversine formula to calculate distance
const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Radius of Earth in km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
};

// Pre-save hook to calculate distances
routeSchema.pre('save', function (next) {
    if (this.isModified('stops')) {
        const stops = this.stops;
        const distances: number[] = [];
        for (let i = 0; i < stops.length - 1; i++) {
            const dist = calculateDistance(
                stops[i].lat,
                stops[i].lng,
                stops[i + 1].lat,
                stops[i + 1].lng
            );
            distances.push(dist);
        }
        this.distances = distances;
    }
    next();
});

export const Route = model<IRoute>('Route', routeSchema);
