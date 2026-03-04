import { Request, Response } from 'express';
import { Route } from '../models/Route';
import { Stop } from '../models/Stop';

export const getRoutes = async (_req: Request, res: Response) => {
    try {
        const routes = await Route.find({ isActive: true });
        res.json({ routes });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching routes', error });
    }
};

export const getStops = async (_req: Request, res: Response) => {
    try {
        const stops = await Stop.find({ isActive: true });
        res.json({ stops });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching stops', error });
    }
};

export const getRouteDetails = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        // Depending on if id is _id or custom routeId string
        const route = await Route.findOne({ routeId: id }).or([{ _id: id }]);
        if (!route) {
            res.status(404).json({ message: 'Route not found' });
            return;
        }
        res.json({ route });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching route details', error });
    }
};
