# Smart Bus Pass System - Quick Start Guide

## Prerequisites Check

Before running the server, ensure you have:

- ✅ Node.js 18+ installed: `node --version`
- ✅ MongoDB running: `sudo systemctl status mongod` or `mongod --version`
- ✅ Redis running: `sudo systemctl status redis` or `redis-cli ping`
- ✅ npm 9+ installed: `npm --version`

## Step-by-Step Setup

### 1. Install Dependencies

```bash
cd /home/socialworker/Desktop/BUSPASSSYSTEM/server
npm install
```

This will install all required packages including:
- Express.js, TypeScript
- MongoDB (Mongoose), Redis
- Socket.IO, Passport.js
- Payment gateway SDKs
- And more...

### 2. Start MongoDB (if not running)

```bash
# Start MongoDB service
sudo systemctl start mongod

# Verify it's running
sudo systemctl status mongod

# Or check connection
mongosh --eval "db.version()"
```

### 3. Start Redis (if not running)

```bash
# Start Redis service
sudo systemctl start redis

# Verify it's running
redis-cli ping
# Should return: PONG
```

### 4. Configure Environment Variables

The `.env` file has been created with default values. You can edit it to customize:

```bash
nano .env
```

**Important settings to review:**
- `MONGODB_URI` - MongoDB connection string
- `REDIS_URL` - Redis connection string
- `JWT_SECRET` - Change to a secure random string
- Payment gateway credentials (use test credentials for development)

### 5. Build TypeScript

```bash
npm run build
```

This compiles TypeScript to JavaScript in the `dist/` folder.

### 6. Run Development Server

```bash
npm run dev
```

You should see:
```
✅ MongoDB connected successfully
✅ Redis connected successfully
✅ Socket.IO initialized successfully

╔════════════════════════════════════════════╗
║   Smart Bus Pass System - Backend API     ║
╠════════════════════════════════════════════╣
║  🚀 Server running on port 5000            ║
║  🌍 Environment: development               ║
║  📡 API Version: v1                        ║
║  🔗 URL: http://0.0.0.0:5000               ║
╚════════════════════════════════════════════╝
```

## Testing the API

### Health Check

```bash
curl http://localhost:5000/health
```

Expected response:
```json
{
  "status": "OK",
  "timestamp": "2026-01-17T...",
  "uptime": 12.34,
  "environment": "development"
}
```

### Register a User

```bash
curl -X POST http://localhost:5000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test@123456",
    "fullName": "Test User",
    "phone": "9841234567"
  }'
```

### Test Real-time with Socket.IO

You can test Socket.IO using a client library or tools like:
- Postman (with WebSocket support)
- Socket.IO client in browser console
- React/React Native app

## Production Deployment

### 1. Set Environment to Production

```bash
# In .env file
NODE_ENV=production
```

### 2. Build for Production

```bash
npm run build
```

### 3. Start Production Server

```bash
npm start
```

### 4. Using PM2 (Recommended)

```bash
# Install PM2 globally
npm install -g pm2

# Start with PM2
pm2 start dist/server.js --name smart-bus-api

# Monitor
pm2 status
pm2 logs smart-bus-api

# Auto-restart on system reboot
pm2 startup
pm2 save
```

## Troubleshooting

### MongoDB Connection Error

```bash
# Check if MongoDB is running
sudo systemctl status mongod

# Check MongoDB logs
sudo tail -f /var/log/mongodb/mongod.log

# Try default connection
mongosh
```

### Redis Connection Error

```bash
# Check if Redis is running
sudo systemctl status redis

# Test Redis connection
redis-cli ping

# Check Redis logs
sudo tail -f /var/log/redis/redis-server.log
```

### Port Already in Use

```bash
# Find process using port 5000
sudo lsof -i :5000

# Kill the process
sudo kill -9 <PID>

# Or change PORT in .env file
PORT=5001
```

### TypeScript Compilation Errors

```bash
# Clean and rebuild
rm -rf dist/
npm run build

# Check for missing types
npm install --save-dev @types/node @types/express
```

## Development Tips

### Hot Reload with Nodemon

The `npm run dev` command uses nodemon for automatic restart on file changes.

### View Logs

Logs are stored in the `logs/` directory:
- `logs/error.log` - Error logs only
- `logs/combined.log` - All logs
- `logs/exceptions.log` - Uncaught exceptions

### Database Inspection

```bash
# Connect to MongoDB
mongosh

# Switch to database
use smart-bus-pass

# View collections
show collections

# Query users
db.users.find().pretty()
```

### Redis Inspection

```bash
# Connect to Redis
redis-cli

# View all keys
KEYS *

# Get specific key
GET "pass:PASS-..."

# Clear all cache (use carefully!)
FLUSHALL
```

## Next Steps

1. **Configure Payment Gateways**: Update `.env` with real credentials
2. **Set up Email**: Configure SMTP for OTP emails
3. **Google OAuth**: Create OAuth app and update credentials
4. **Create Admin User**: Register first user and manually set role to 'admin' in database
5. **Frontend Integration**: Connect React/React Native frontend to this API

## API Documentation

Full API documentation is available in the [README.md](file:///home/socialworker/Desktop/BUSPASSSYSTEM/server/README.md).

### Key Endpoints:

- **Auth**: `/api/v1/auth/*`
- **Passes**: `/api/v1/pass/*`
- **Scanning**: `/api/v1/scan/*`
- **Payment**: `/api/v1/payment/*`
- **Buses**: `/api/v1/buses/*`
- **Routes**: `/api/v1/routes/*`

All endpoints use JSON for request/response bodies.

## Support

For issues or questions:
- Check the [walkthrough.md](file:////home/socialworker/.gemini/antigravity/brain/370fd200-759f-4c8c-a07b-0ccb9aa1daa7/walkthrough.md) for detailed documentation
- Review the [implementation_plan.md](file:////home/socialworker/.gemini/antigravity/brain/370fd200-759f-4c8c-a07b-0ccb9aa1daa7/implementation_plan.md) for architecture details
- Inspect logs in `logs/` directory
