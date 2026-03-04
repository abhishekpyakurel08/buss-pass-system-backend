# Smart Bus Pass System - Backend API

A production-ready backend server for Smart Bus Pass System built with Node.js, Express, TypeScript, MongoDB, and Redis. Features include real-time bus tracking, QR/NFC pass scanning, multiple payment gateway integrations (eSewa, Connect IPS, Khalti), and comprehensive authentication.

## 🚀 Features

- **Authentication & Authorization**
  - Email/Password registration with OTP verification
  - Google OAuth 2.0 integration
  - JWT-based authentication with refresh tokens
  - Role-based access control (Passenger, Driver, Admin)

- **Pass Management**
  - Multiple pass types (Daily, Weekly, Monthly, Yearly)
  - QR code generation with auto-refresh every 18 seconds
  - NFC card support for contactless payments
  - Balance tracking and recharge functionality

- **Scanning System**
  - QR code and NFC card validation
  - Intelligent fare calculation with dynamic pricing
  - Peak hour surcharges and passenger type discounts
  - Transfer detection within 60-minute window
  - Real-time balance updates via Socket.IO

- **Payment Integration**
  - **eSewa**: Popular digital wallet in Nepal
  - **Connect IPS**: Bank payment gateway (20+ banks supported)
  - **Khalti**: Alternative digital payment system
  - Automatic balance crediting after successful payment
  - Transaction history and email confirmations

- **Real-time Bus Tracking**
  - Live GPS location updates via Socket.IO
  - Route-based bus tracking
  - Passenger count management
  - Driver-to-bus assignment

- **Admin Dashboard**
  - User management
  - Bus and route CRUD operations
  - Revenue reports and analytics
  - System monitoring

## 📋 Prerequisites

- **Node.js** 18.0.0 or higher
- **MongoDB** 4.4 or higher
- **Redis** 6.0 or higher
- **npm** 9.0.0 or higher

## 🛠️ Installation

1. **Clone the repository**
   ```bash
   cd /home/socialworker/Desktop/BUSPASSSYSTEM/server
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```

   Edit `.env` and configure:
   - MongoDB connection URL
   - Redis connection URL
   - JWT secrets
   - Payment gateway credentials (eSewa, Connect IPS, Khalti)
   - SMTP settings for email
   - Google OAuth credentials

4. **Build the project**
   ```bash
   npm run build
   ```

## 🚀 Running the Server

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm run build
npm start
```

## 📁 Project Structure

```
src/
├── config/           # Configuration files
│   ├── database.ts   # MongoDB connection
│   ├── redis.ts      # Redis client
│   └── passport.ts   # Passport.js strategies
├── controllers/      # Route controllers
│   ├── authController.ts
│   ├── passController.ts
│   ├── scanController.ts
│   ├── paymentController.ts
│   ├── busController.ts
│   └── routeController.ts
├── models/           # Mongoose models
│   ├── User.ts
│   ├── Pass.ts
│   ├── Bus.ts
│   ├── Route.ts
│   ├── Transaction.ts
│   └── ScanLog.ts
├── routes/           # Express routes
│   ├── auth.routes.ts
│   ├── pass.routes.ts
│   ├── scan.routes.ts
│   ├── payment.routes.ts
│   ├── bus.routes.ts
│   └── route.routes.ts
├── services/         # Business logic
│   ├── fareService.ts
│   └── payment/
│       ├── esewaService.ts
│       ├── connectIPSService.ts
│       └── khaltiService.ts
├── middleware/       # Express middleware
│   └── auth.ts
├── socket/           # Socket.IO setup
│   └── index.ts
├── utils/            # Utility functions
│   ├── logger.ts
│   ├── qrGenerator.ts
│   ├── otpGenerator.ts
│   └── emailService.ts
├── app.ts            # Express app configuration
└── server.ts         # Server entry point
```

## 🔑 API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register with email/password
- `POST /api/v1/auth/verify-otp` - Verify OTP
- `POST /api/v1/auth/login` - Login
- `GET /api/v1/auth/google` - Google OAuth login
- `POST /api/v1/auth/refresh-token` - Refresh access token

### Pass Management
- `POST /api/v1/pass/purchase` - Purchase a new pass
- `GET /api/v1/pass/user/all` - Get all user passes
- `GET /api/v1/pass/:passId` - Get pass details
- `POST /api/v1/pass/:passId/recharge` - Recharge pass balance
- `POST /api/v1/pass/:passId/link-nfc` - Link NFC card

### Scanning
- `POST /api/v1/scan/qr` - Scan QR code (Driver only)
- `POST /api/v1/scan/nfc` - Scan NFC card (Driver only)
- `GET /api/v1/scan/history` - Get scan history

### Payment
- `POST /api/v1/payment/esewa/initiate` - Initiate eSewa payment
- `GET /api/v1/payment/esewa/callback` - eSewa callback
- `POST /api/v1/payment/connectips/initiate` - Initiate Connect IPS payment
- `POST /api/v1/payment/khalti/initiate` - Initiate Khalti payment
- `GET /api/v1/payment/transactions` - Get transaction history

### Bus Management
- `GET /api/v1/buses` - Get all buses
- `GET /api/v1/buses/:busId` - Get bus details
- `POST /api/v1/buses` - Create bus (Admin only)
- `PUT /api/v1/buses/:busId/location` - Update bus location (Driver only)

### Route Management
- `GET /api/v1/routes` - Get all routes
- `GET /api/v1/routes/:routeId` - Get route details
- `POST /api/v1/routes` - Create route (Admin only)
- `PUT /api/v1/routes/:routeId` - Update route (Admin only)

## 🔌 Socket.IO Events

### Client → Server
- `track:bus` - Start tracking a bus
- `driver:location:update` - Update bus location (Driver only)

### Server → Client
- `bus:location:updated` - Bus location update notification
- `scan:completed` - Scan completed notification
- `balance:low` - Low balance alert

## 🔒 Security Features

- **Helmet.js** - Security headers
- **Rate Limiting** - 100 requests per 15 minutes
- **CORS** - Configurable origin whitelist
- **JWT Authentication** - Token-based auth
- **bcrypt** - Password hashing (10 rounds)
- **Mongo Sanitization** - Prevent NoSQL injection
- **Input Validation** - express-validator

## 💳 Payment Gateway Configuration

### eSewa
1. Register at https://esewa.com.np/
2. Get Merchant ID and Service Code
3. Set in `.env`:
   ```
   ESEWA_MERCHANT_ID=your_merchant_id
   ESEWA_SERVICE_CODE=your_service_code
   ```

### Connect IPS (NCHL)
1. Contact your bank for Connect IPS integration
2. Get Merchant ID, App ID, and Hash Secret
3. Set in `.env`:
   ```
   CONNECTIPS_MERCHANT_ID=your_merchant_id
   CONNECTIPS_APP_ID=your_app_id
   CONNECTIPS_HASH_SECRET=your_secret
   ```

### Khalti
1. Register at https://khalti.com/
2. Get Public and Secret Keys
3. Set in `.env`:
   ```
   KHALTI_PUBLIC_KEY=your_public_key
   KHALTI_SECRET_KEY=your_secret_key
   ```

## 🧪 Testing

```bash
npm test
```

## 📝 Environment Variables

See `.env.example` for all available environment variables.

## 🤝 Contributing

Contributions are welcome! Please follow the existing code style and add tests for new features.

## 📄 License

ISC

## 👨‍💻 Developer

Smart Bus Pass System Backend
