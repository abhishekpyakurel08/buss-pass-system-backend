import mongoose, { Document, Schema } from 'mongoose';

export enum UserRole {
    PASSENGER = 'passenger',
    DRIVER = 'driver',
    ADMIN = 'admin',
    GOVERNMENT = 'government',
}

export interface IUser extends Document {
    userId: string; // Keeping for existing logic compatibility
    email: string;
    password?: string;
    fullname: {
        firstName: string;
        lastName: string;
    };
    phone: string;
    balance: number;
    role: UserRole;
    verified: boolean;
    photo?: string;

    // Security & Auth
    resetOtp?: string;
    resetOtpExpiry?: Date;
    resetToken?: string;
    otpAttempts: number;
    otpLastSent?: Date;
    isLocked: boolean;
    lockUntil?: Date;

    // Legacy/Existing fields support (optional)
    googleId?: string;
    defaultLocation?: {
        type: string;
        coordinates: [number, number];
        address?: string;
    };

    // Virtual
    fullName: string;

    createdAt: Date;
    updatedAt: Date;
    comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
    {
        userId: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },
        fullname: {
            firstName: { type: String, required: true, trim: true },
            lastName: { type: String, required: true, trim: true },
        },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            index: true,
        },
        password: {
            type: String,
            select: false, // Do not return password by default
        },
        phone: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            index: true,
        },
        role: {
            type: String,
            enum: Object.values(UserRole),
            default: UserRole.PASSENGER,
            index: true,
        },
        balance: {
            type: Number,
            default: 0,
        },
        verified: {
            type: Boolean,
            default: false,
            index: true,
        },
        photo: {
            type: String,
            default: '',
        },

        // Security Fields
        resetOtp: { type: String, select: false },
        resetOtpExpiry: { type: Date, select: false },
        resetToken: { type: String, select: false },
        otpAttempts: { type: Number, default: 0 },
        otpLastSent: { type: Date },
        isLocked: { type: Boolean, default: false },
        lockUntil: { type: Date },

        // Legacy / Social Auth
        googleId: { type: String, sparse: true },

        defaultLocation: {
            type: { type: String, enum: ['Point'], default: 'Point' },
            coordinates: { type: [Number], default: [0, 0] },
            address: String,
        },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

// Virtual for backward compatibility with 'fullName' string access
userSchema.virtual('fullName').get(function () {
    if (this.fullname) {
        return `${this.fullname.firstName} ${this.fullname.lastName}`;
    }
    return '';
});

// Indexes
userSchema.index({ role: 1, verified: 1 });
userSchema.index({ email: 1 });
userSchema.index({ phone: 1 });

// Methods
userSchema.methods.comparePassword = async function (
    candidatePassword: string
): Promise<boolean> {
    const bcrypt = await import('bcrypt');
    if (!this.password) return false;
    return bcrypt.compare(candidatePassword, this.password);
};

// Pre-save hook to hash password
userSchema.pre('save', async function (next) {
    if (!this.isModified('password') || !this.password) {
        return next();
    }

    try {
        const bcrypt = await import('bcrypt');
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error: any) {
        next(error);
    }
});

export const User = mongoose.model<IUser>('User', userSchema);
