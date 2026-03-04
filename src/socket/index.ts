import { Server, Socket } from 'socket.io';
import { Server as HTTPServer } from 'http';
import jwt from 'jsonwebtoken';
import { logger } from '../utils/logger';
import { Bus } from '../models/Bus';
import { ChatMessage } from '../models/ChatMessage';
import { cacheHelper } from '../config/redis';
import { AlertService } from '../services/alertService';

export let io: Server;

export const initializeSocket = (server: HTTPServer): Server => {
    io = new Server(server, {
        cors: {
            origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
            credentials: true,
        },
        transports: ['websocket', 'polling'],
        pingInterval: parseInt(process.env.SOCKET_PING_INTERVAL || '25000', 10),
        pingTimeout: parseInt(process.env.SOCKET_PING_TIMEOUT || '60000', 10),
    });

    // Authentication middleware
    io.use(async (socket: Socket, next) => {
        try {
            const token = socket.handshake.auth.token;

            if (!token) {
                return next(new Error('Authentication error'));
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
                userId: string;
                role: string;
            };

            socket.data.userId = decoded.userId;
            socket.data.role = decoded.role;

            next();
        } catch (error) {
            next(new Error('Authentication error'));
        }
    });

    // Main connection handler
    io.on('connection', (socket: Socket) => {
        logger.info(`Socket connected: ${socket.id}, User: ${socket.data.userId}`);

        // Join user-specific room
        socket.join(`user:${socket.data.userId}`);
        // Join role-specific room
        socket.join(`role:${socket.data.role}`);

        // Bus Tracking Events
        socket.on('track:bus', (busId: string) => {
            socket.join(`bus:${busId}`);
            logger.info(`User ${socket.data.userId} started tracking bus ${busId}`);
        });

        socket.on('untrack:bus', (busId: string) => {
            socket.leave(`bus:${busId}`);
            logger.info(`User ${socket.data.userId} stopped tracking bus ${busId}`);
        });

        // Driver location update (from driver app)
        socket.on('driver:location:update', async (data: {
            busId: string;
            latitude: number;
            longitude: number;
            currentPassengers?: number;
        }) => {
            try {
                if (socket.data.role !== 'driver') {
                    return;
                }

                const { busId, latitude, longitude, currentPassengers } = data;

                // Update bus location in database
                const bus = await Bus.findOne({ busId });
                if (bus && bus.driverId === socket.data.userId) {
                    bus.currentLocation = {
                        lat: latitude,
                        lng: longitude,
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
                        300
                    );

                    // Broadcast to all users tracking this bus
                    const locationData = {
                        busId,
                        latitude,
                        longitude,
                        currentPassengers,
                        timestamp: new Date(),
                    };

                    io.to(`bus:${busId}`).emit('bus:location:updated', locationData);

                    // Also broadcast to the route room for aggregate tracking
                    if (bus.routeId) {
                        io.of('/bus-tracking').to(`route:${bus.routeId}`).emit('bus:location:updated', {
                            ...locationData,
                            routeId: bus.routeId
                        });
                    }

                    // Check for stop alerts (Arrival/Missed)
                    AlertService.handleLocationUpdate(busId, latitude, longitude);
                }
            } catch (error) {
                logger.error('Driver location update error:', error);
            }
        });

        // Scan event (real-time scan notification)
        socket.on('scan:notify', (data: {
            userId: string;
            passId: string;
            fareDeducted: number;
            balance: number;
        }) => {
            // Notify the passenger
            io.to(`user:${data.userId}`).emit('scan:completed', {
                passId: data.passId,
                fareDeducted: data.fareDeducted,
                balance: data.balance,
                timestamp: new Date(),
            });
        });

        // Balance update notification
        socket.on('balance:alert', (data: {
            userId: string;
            balance: number;
            threshold: number;
        }) => {
            io.to(`user:${data.userId}`).emit('balance:low', {
                balance: data.balance,
                threshold: data.threshold,
                message: `Your balance is low. Please recharge soon.`,
            });
        });

        // Chat Events
        socket.on('chat:join', (busId: string) => {
            socket.join(`bus-chat:${busId}`);
            logger.info(`User ${socket.data.userId} joined chat for bus ${busId}`);
        });

        socket.on('chat:leave', (busId: string) => {
            socket.leave(`bus-chat:${busId}`);
        });

        socket.on('chat:message', async (data: {
            busId: string;
            message: string;
            type?: 'private' | 'broadcast' | 'emergency';
            receiverId?: string;
        }) => {
            try {
                // Determine if sender is driver
                const isDriver = socket.data.role === 'driver';

                // Broadcast message to the bus chat room
                const messagePayload = {
                    senderId: socket.data.userId,
                    senderRole: socket.data.role,
                    busId: data.busId,
                    message: data.message,
                    type: data.type || (isDriver ? 'broadcast' : 'private'),
                    timestamp: new Date()
                };

                // Emit to the room
                io.to(`bus-chat:${data.busId}`).emit('chat:receive', messagePayload);

                // Persist message
                await ChatMessage.create({
                    senderId: socket.data.userId,
                    receiverId: data.receiverId,
                    busId: data.busId as any,
                    message: data.message,
                    type: messagePayload.type,
                    timestamp: messagePayload.timestamp
                });

            } catch (error) {
                logger.error('Chat Error:', error);
            }
        });

        // Disconnect handler
        socket.on('disconnect', () => {
            logger.info(`Socket disconnected: ${socket.id}`);
        });

        // Error handler
        socket.on('error', (error) => {
            logger.error(`Socket error for ${socket.id}:`, error);
        });
    });

    // Bus tracking namespace
    const busTracking = io.of('/bus-tracking');

    busTracking.on('connection', (socket: Socket) => {
        logger.info(`Bus tracking namespace connected: ${socket.id}`);

        socket.on('subscribe:route', (routeId: string) => {
            socket.join(`route:${routeId}`);
        });

        socket.on('unsubscribe:route', (routeId: string) => {
            socket.leave(`route:${routeId}`);
        });
    });

    logger.info('✅ Socket.IO initialized successfully');

    return io;
};

// Helper function to emit events from other parts of the application
export const emitToUser = (userId: string, event: string, data: any) => {
    if (io) {
        io.to(`user:${userId}`).emit(event, data);
    }
};

export const emitToBus = (busId: string, event: string, data: any) => {
    if (io) {
        io.to(`bus:${busId}`).emit(event, data);
    }
};

export const emitToRoute = (routeId: string, event: string, data: any) => {
    if (io) {
        io.of('/bus-tracking').to(`route:${routeId}`).emit(event, data);
    }
};
