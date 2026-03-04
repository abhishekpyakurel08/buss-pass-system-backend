import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { Bus, BusStatus } from '../models/Bus';
import { AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { cacheHelper } from '../config/redis';

export const getAllBuses = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { status, routeId } = req.query;

        const filter: any = {};
        if (status) filter.status = status;
        if (routeId) filter.routeId = routeId;

        const buses = await Bus.find(filter)
            .populate('route', 'routeName routeNumber')
            .populate('driver', 'fullName email');

        res.status(200).json({ buses });
    } catch (error: any) {
        logger.error('Get all buses error:', error);
        res.status(500).json({ error: 'Failed to get buses' });
    }
};

export const getBusById = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { busId } = req.params;

        const bus = await Bus.findOne({ busId })
            .populate('route', 'routeName routeNumber')
            .populate('driver', 'fullName email');

        if (!bus) {
            res.status(404).json({ error: 'Bus not found' });
            return;
        }

        res.status(200).json({ bus });
    } catch (error: any) {
        logger.error('Get bus by ID error:', error);
        res.status(500).json({ error: 'Failed to get bus' });
    }
};

export const createBus = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { busNumber, routeId, capacity, metadata } = req.body;

        if (!busNumber || !capacity) {
            res.status(400).json({ error: 'Bus number and capacity are required' });
            return;
        }

        // Check if bus number already exists
        const existingBus = await Bus.findOne({ busNumber });
        if (existingBus) {
            res.status(409).json({ error: 'Bus number already exists' });
            return;
        }

        const busId = `BUS-${uuidv4()}`;
        const bus = await Bus.create({
            busId,
            busNumber,
            routeId,
            capacity,
            currentPassengers: 0,
            status: BusStatus.INACTIVE,
            currentLocation: {
                type: 'Point',
                coordinates: [0, 0],
            },
            metadata,
            lastUpdated: new Date(),
        });

        logger.info(`Bus created: ${busId}`);

        res.status(201).json({
            message: 'Bus created successfully',
            bus,
        });
    } catch (error: any) {
        logger.error('Create bus error:', error);
        res.status(500).json({ error: 'Failed to create bus' });
    }
};

export const updateBusLocation = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { busId } = req.params;
        const { latitude, longitude, currentPassengers } = req.body;
        const driver = req.user!;

        const bus = await Bus.findOne({ busId });

        if (!bus) {
            res.status(404).json({ error: 'Bus not found' });
            return;
        }

        // Verify driver is assigned to this bus
        if (bus.driverId?.toString() !== driver.userId.toString()) {
            res.status(403).json({ error: 'You are not assigned to this bus' });
            return;
        }

        bus.currentLocation = {
            lat: latitude,
            lng: longitude
        };

        if (currentPassengers !== undefined) {
            bus.currentPassengers = currentPassengers;
        }

        bus.lastUpdated = new Date();
        await bus.save();

        // Cache the location
        await cacheHelper.set(
            `bus:location:${busId}`,
            { latitude, longitude, currentPassengers, lastUpdated: bus.lastUpdated },
            300 // 5 minutes
        );

        logger.info(`Bus location updated: ${busId}`);

        res.status(200).json({
            message: 'Location updated successfully',
            location: bus.currentLocation,
        });
    } catch (error: any) {
        logger.error('Update bus location error:', error);
        res.status(500).json({ error: 'Failed to update location' });
    }
};

export const assignDriver = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { busId } = req.params;
        const { driverId } = req.body;

        const bus = await Bus.findOne({ busId });

        if (!bus) {
            res.status(404).json({ error: 'Bus not found' });
            return;
        }

        bus.driverId = driverId;
        await bus.save();

        logger.info(`Driver ${driverId} assigned to bus ${busId}`);

        res.status(200).json({
            message: 'Driver assigned successfully',
            bus,
        });
    } catch (error: any) {
        logger.error('Assign driver error:', error);
        res.status(500).json({ error: 'Failed to assign driver' });
    }
};

export const updateBusStatus = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { busId } = req.params;
        const { status } = req.body;

        if (!Object.values(BusStatus).includes(status)) {
            res.status(400).json({ error: 'Invalid status' });
            return;
        }

        const bus = await Bus.findOne({ busId });

        if (!bus) {
            res.status(404).json({ error: 'Bus not found' });
            return;
        }

        bus.status = status;
        await bus.save();

        logger.info(`Bus status updated: ${busId} -> ${status}`);

        res.status(200).json({
            message: 'Bus status updated successfully',
            status: bus.status,
        });
    } catch (error: any) {
        logger.error('Update bus status error:', error);
        res.status(500).json({ error: 'Failed to update bus status' });
    }
};
