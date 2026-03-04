import { Server, Socket } from 'socket.io';
import { logger } from '../utils/logger';
import { redisClient } from '../config/redis';

export interface BusLocationUpdate {
  busId: string;
  routeId: string;
  location: {
    latitude: number;
    longitude: number;
  };
  speed: number;
  heading: number;
  timestamp: Date;
  nextStop?: string;
  eta?: number;
}

export interface RealtimeAlert {
  alertId: string;
  type: 'delay' | 'cancellation' | 'emergency' | 'maintenance';
  message: string;
  affectedRoutes: string[];
  affectedBuses: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
  timestamp: Date;
  expiresAt?: Date;
}

export interface PassengerCount {
  busId: string;
  count: number;
  capacity: number;
  timestamp: Date;
}

class RealtimeService {
  private io: Server;
  private connectedClients: Map<string, Socket> = new Map();
  private busSubscriptions: Map<string, Set<string>> = new Map(); // busId -> Set of socketIds
  private routeSubscriptions: Map<string, Set<string>> = new Map(); // routeId -> Set of socketIds

  constructor(io: Server) {
    this.io = io;
    this.setupEventHandlers();
  }

  private setupEventHandlers() {
    this.io.on('connection', (socket: Socket) => {
      logger.info(`Client connected: ${socket.id}`);
      this.connectedClients.set(socket.id, socket);

      // Handle client subscriptions
      socket.on('subscribe:bus', (busId: string) => {
        this.subscribeToBus(socket.id, busId);
      });

      socket.on('unsubscribe:bus', (busId: string) => {
        this.unsubscribeFromBus(socket.id, busId);
      });

      socket.on('subscribe:route', (routeId: string) => {
        this.subscribeToRoute(socket.id, routeId);
      });

      socket.on('unsubscribe:route', (routeId: string) => {
        this.unsubscribeFromRoute(socket.id, routeId);
      });

      socket.on('subscribe:location', (data: { latitude: number; longitude: number; radius: number }) => {
        this.subscribeToLocation(socket.id, data);
      });

      // Handle disconnection
      socket.on('disconnect', () => {
        logger.info(`Client disconnected: ${socket.id}`);
        this.handleDisconnection(socket.id);
      });
    });
  }

  private subscribeToBus(socketId: string, busId: string) {
    if (!this.busSubscriptions.has(busId)) {
      this.busSubscriptions.set(busId, new Set());
    }
    this.busSubscriptions.get(busId)!.add(socketId);
    
    const socket = this.connectedClients.get(socketId);
    if (socket) {
      socket.join(`bus:${busId}`);
      socket.emit('subscribed:bus', { busId });
    }
    
    logger.debug(`Socket ${socketId} subscribed to bus ${busId}`);
  }

  private unsubscribeFromBus(socketId: string, busId: string) {
    const subscriptions = this.busSubscriptions.get(busId);
    if (subscriptions) {
      subscriptions.delete(socketId);
      if (subscriptions.size === 0) {
        this.busSubscriptions.delete(busId);
      }
    }
    
    const socket = this.connectedClients.get(socketId);
    if (socket) {
      socket.leave(`bus:${busId}`);
      socket.emit('unsubscribed:bus', { busId });
    }
    
    logger.debug(`Socket ${socketId} unsubscribed from bus ${busId}`);
  }

  private subscribeToRoute(socketId: string, routeId: string) {
    if (!this.routeSubscriptions.has(routeId)) {
      this.routeSubscriptions.set(routeId, new Set());
    }
    this.routeSubscriptions.get(routeId)!.add(socketId);
    
    const socket = this.connectedClients.get(socketId);
    if (socket) {
      socket.join(`route:${routeId}`);
      socket.emit('subscribed:route', { routeId });
    }
    
    logger.debug(`Socket ${socketId} subscribed to route ${routeId}`);
  }

  private unsubscribeFromRoute(socketId: string, routeId: string) {
    const subscriptions = this.routeSubscriptions.get(routeId);
    if (subscriptions) {
      subscriptions.delete(socketId);
      if (subscriptions.size === 0) {
        this.routeSubscriptions.delete(routeId);
      }
    }
    
    const socket = this.connectedClients.get(socketId);
    if (socket) {
      socket.leave(`route:${routeId}`);
      socket.emit('unsubscribed:route', { routeId });
    }
    
    logger.debug(`Socket ${socketId} unsubscribed from route ${routeId}`);
  }

  private subscribeToLocation(socketId: string, data: { latitude: number; longitude: number; radius: number }) {
    const socket = this.connectedClients.get(socketId);
    if (socket) {
      socket.join(`location:${socketId}`);
      socket.emit('subscribed:location', data);
    }
    
    // Store location subscription in Redis for geospatial queries
    redisClient.setEx(
      `location_subscription:${socketId}`,
      3600, // 1 hour expiry
      JSON.stringify(data)
    );
    
    logger.debug(`Socket ${socketId} subscribed to location updates`);
  }

  private handleDisconnection(socketId: string) {
    this.connectedClients.delete(socketId);
    
    // Clean up subscriptions
    for (const [busId, subscribers] of this.busSubscriptions.entries()) {
      subscribers.delete(socketId);
      if (subscribers.size === 0) {
        this.busSubscriptions.delete(busId);
      }
    }
    
    for (const [routeId, subscribers] of this.routeSubscriptions.entries()) {
      subscribers.delete(socketId);
      if (subscribers.size === 0) {
        this.routeSubscriptions.delete(routeId);
      }
    }
    
    // Remove location subscription
    redisClient.del(`location_subscription:${socketId}`);
  }

  // Public methods for broadcasting updates
  public broadcastBusLocation(update: BusLocationUpdate) {
    this.io.to(`bus:${update.busId}`).emit('bus:location', update);
    this.io.to(`route:${update.routeId}`).emit('bus:location', update);
    
    // Check for location-based subscribers
    this.broadcastToLocationSubscribers(update);
    
    // Cache latest location
    redisClient.setEx(
      `bus_location:${update.busId}`,
      300, // 5 minutes
      JSON.stringify(update)
    );
    
    logger.debug(`Broadcasted location update for bus ${update.busId}`);
  }

  public broadcastAlert(alert: RealtimeAlert) {
    // Broadcast to affected routes
    alert.affectedRoutes.forEach(routeId => {
      this.io.to(`route:${routeId}`).emit('alert', alert);
    });
    
    // Broadcast to affected buses
    alert.affectedBuses.forEach(busId => {
      this.io.to(`bus:${busId}`).emit('alert', alert);
    });
    
    // Cache alert
    redisClient.setEx(
      `alert:${alert.alertId}`,
      alert.expiresAt ? Math.floor((alert.expiresAt.getTime() - Date.now()) / 1000) : 3600,
      JSON.stringify(alert)
    );
    
    logger.info(`Broadcasted alert: ${alert.alertId}`);
  }

  public broadcastPassengerCount(data: PassengerCount) {
    this.io.to(`bus:${data.busId}`).emit('bus:passenger_count', data);
    
    // Cache passenger count
    redisClient.setEx(
      `bus_passengers:${data.busId}`,
      300, // 5 minutes
      JSON.stringify(data)
    );
    
    logger.debug(`Broadcasted passenger count for bus ${data.busId}: ${data.count}/${data.capacity}`);
  }

  private async broadcastToLocationSubscribers(update: BusLocationUpdate) {
    try {
      const keys = await redisClient.keys('location_subscription:*');
      
      for (const key of keys) {
        const subscription = await redisClient.get(key);
        if (subscription) {
          const { latitude, longitude, radius } = JSON.parse(subscription);
          const distance = this.calculateDistance(
            latitude,
            longitude,
            update.location.latitude,
            update.location.longitude
          );
          
          if (distance <= radius) {
            const socketId = key.split(':')[1];
            const socket = this.connectedClients.get(socketId);
            if (socket) {
              socket.emit('bus:location:nearby', update);
            }
          }
        }
      }
    } catch (error) {
      logger.error('Error broadcasting to location subscribers:', error);
    }
  }

  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth's radius in kilometers
    const dLat = this.toRadians(lat2 - lat1);
    const dLon = this.toRadians(lon2 - lon1);
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRadians(lat1)) * Math.cos(this.toRadians(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c * 1000; // Convert to meters
  }

  private toRadians(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  // Health check method
  public getStats() {
    return {
      connectedClients: this.connectedClients.size,
      busSubscriptions: Array.from(this.busSubscriptions.entries()).map(([busId, subscribers]) => ({
        busId,
        subscriberCount: subscribers.size
      })),
      routeSubscriptions: Array.from(this.routeSubscriptions.entries()).map(([routeId, subscribers]) => ({
        routeId,
        subscriberCount: subscribers.size
      }))
    };
  }
}

export default RealtimeService;
