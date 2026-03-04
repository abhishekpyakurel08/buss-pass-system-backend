import { Bus, BusStatus } from '../models/Bus';
import { io } from '../socket';
import { logger } from '../utils/logger';

export class BusSimulatorService {
    private static interval: NodeJS.Timeout | null = null;

    static start() {
        if (this.interval) return;

        logger.info('🚌 Starting Bus Movement Simulator...');

        this.interval = setInterval(async () => {
            try {
                const activeBuses = await Bus.find({
                    status: BusStatus.ACTIVE,
                    routeId: { $exists: true }
                }).populate('routeId');

                for (const bus of activeBuses) {
                    const route = bus.routeId as any;
                    if (!route) continue;

                    if (!bus.currentLocation || !bus.currentLocation.lat) {
                        if (route.stops && route.stops.length > 0) {
                            bus.currentLocation = {
                                lat: route.stops[0].lat,
                                lng: route.stops[0].lng
                            };
                        } else {
                            bus.currentLocation = { lat: 27.7172, lng: 85.3240 };
                        }
                    }

                    // Move towards a random direction or "jitter"
                    bus.currentLocation.lat += (Math.random() - 0.5) * 0.0005;
                    bus.currentLocation.lng += (Math.random() - 0.5) * 0.0005;
                    bus.lastUpdated = new Date();

                    const busIdStr = (bus as any).busId || (bus as any)._id.toString();
                    const routeIdStr = route._id.toString();

                    const locationData = {
                        busId: busIdStr,
                        routeId: routeIdStr,
                        latitude: bus.currentLocation.lat,
                        longitude: bus.currentLocation.lng,
                        currentPassengers: bus.currentPassengers || Math.floor(Math.random() * 30),
                        timestamp: bus.lastUpdated
                    };

                    if (io) {
                        // Broadcast to specific bus listeners
                        io.to(`bus:${busIdStr}`).emit('bus:location:updated', locationData);

                        // Broadcast to route tracking namespace
                        io.of('/bus-tracking').to(`route:${routeIdStr}`).emit('bus:location:updated', locationData);
                    }
                }
            } catch (error) {
                logger.error('Simulator Error:', error);
            }
        }, 3000); // Every 3 seconds
    }

    static stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
            logger.info('🛑 Bus Movement Simulator Stopped.');
        }
    }
}
