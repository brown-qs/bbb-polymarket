# Polymarket Alert System 🚨

A modular real-time listener that monitors Polymarket for large trades (≥$3,500 USDC) and sends alerts for both "Freshie" traders and "Pro" traders based on different criteria.

## Features

- 🔍 **Real-time Monitoring**: Listens to `OrdersMatched` events on both Polymarket exchange contracts using WebSocket connections
- 💰 **Large Trade Detection**: Filters trades ≥$3,500 USDC
- 👶 **Freshie Module**: Identifies traders with <10 market participations using Polymarket API
- 💎 **Pro Module**: Identifies advanced traders based on top profits list OR high winrate (70%+) with $1000+ trades
- 📱 **Dual Telegram Notifications**: Separate channels for Freshies and Pro traders
- 🛡️ **Duplicate Prevention**: Avoids processing the same trade multiple times
- 🔄 **Multi-Contract Support**: Monitors both main exchange and CTF exchange contracts
- 🔌 **WebSocket Reliability**: Automatic reconnection with exponential backoff
- ⚡ **Low Latency**: Real-time event notifications (not polling)
- 📊 **Winrate Calculation**: Fetches all closed positions with pagination to calculate accurate winrates
- 🗄️ **Comprehensive Database**: PostgreSQL with Prisma ORM for full trade tracking and analytics
- 📈 **Market Analytics**: Real-time market statistics and trade counts
- 👥 **Trader Analytics**: Individual trader statistics, winrates, and PnL tracking

## Database Architecture

The system uses a comprehensive PostgreSQL database with the following key models:

- **Trades**: Complete trade records with all metadata
- **Markets**: Market information and statistics
- **TopProfitTraders**: Top 100 profit traders from Polymarket API
- **TraderStats**: Individual trader analytics and performance
- **MarketStats**: Market-level analytics and volume tracking

See [Database Schema Documentation](docs/DATABASE_SCHEMA.md) for detailed information.

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Environment Configuration

Copy the example environment file and configure your settings:

```bash
cp env.example .env
```

Edit `.env` with your configuration:

```env
# RPC Configuration
POLYGON_WS_URL=wss://polygon-rpc.com
POLYGON_RPC_URL=https://polygon-rpc.com

# Telegram Bot Configuration
TELEGRAM_BOT_TOKEN=your_telegram_bot_token_here
TELEGRAM_FRESHIE_CHAT_ID=your_freshie_telegram_chat_id_here
TELEGRAM_PRO_CHAT_ID=your_pro_telegram_chat_id_here

# Polymarket API
POLYMARKET_API_URL=https://gamma-api.polymarket.com

# Contract Addresses (default values)
EXCHANGE_CONTRACT=0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E
CTF_EXCHANGE_CONTRACT=0xc5d563a36ae78145c45a50134d48a1215220f80a

# Database
DATABASE_URL="postgresql://username:password@localhost:5432/polymarket_alerts?schema=public"

# Configuration
MIN_TRADE_AMOUNT_USDC=3500
MAX_MARKET_PARTICIPATIONS=10
```

### 3. Database Setup

Set up PostgreSQL database and initialize the schema:

```bash
# Generate Prisma client
npm run db:generate

# Push schema to database (creates tables)
npm run db:push

# Sync top profit traders from Polymarket API
npm run update-top-profits
```

### 4. Telegram Bot Setup

1. Create a new bot by messaging [@BotFather](https://t.me/botfather) on Telegram
2. Get your bot token and add it to `.env`
3. Get your chat ID (you can use [@userinfobot](https://t.me/userinfobot))
4. Add the bot to your channel/group and make it an admin

### 4. Run the Listener

```bash
# Production
npm start

# Development (with auto-restart)
npm run dev
```

## Available Scripts

- `npm run build` - Build TypeScript to JavaScript
- `npm start` - Start the application
- `npm run dev` - Start in development mode with auto-restart
- `npm run setup` - Initial project setup
- `npm run test-api` - Test Polymarket API connectivity
- `npm run test-websocket` - Test WebSocket connection
- `npm run test-modules` - Test Freshies and Pro modules
- `npm run update-top-profits` - Update top profits list from Polymarket API
- `npm run db:generate` - Generate Prisma client
- `npm run db:push` - Push schema to database
- `npm run db:migrate` - Run database migrations
- `npm run clean` - Clean build directory

## Architecture

The system is built with a modular architecture:

```
src/
├── modules/
│   ├── FreshiesModule.ts    # Handles freshie detection and notifications
│   └── ProModule.ts         # Handles pro trader detection and notifications
├── services/
│   └── DatabaseService.ts   # Database operations and analytics
├── scripts/
│   └── updateTopProfits.ts  # Sync top profit traders from API
├── types/
│   └── index.ts             # TypeScript type definitions
├── prisma/
│   └── schema.prisma        # Database schema definition
└── index.ts                 # Main listener and module orchestration
```

### Module Responsibilities

- **FreshiesModule**: Detects traders with <10 market participations
- **ProModule**: Detects advanced traders using top profits list or winrate calculation
- **DatabaseService**: Manages comprehensive trade tracking and analytics
- **Main Listener**: Orchestrates both modules and handles WebSocket events

## How It Works

### Event Monitoring
The listener monitors the `OrdersMatched` event from both Polymarket exchange contracts:
- **Main Exchange**: `0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E`
- **CTF Exchange**: `0xc5d563a36ae78145c45a50134d48a1215220f80a`

### Trade Amount Detection
For each `OrdersMatched` event, the system:
1. Checks if `makerAssetId` or `takerAssetId` equals `0` (USDC)
2. Extracts the corresponding `makerAmountFilled` or `takerAmountFilled`
3. Converts from wei to USDC (6 decimals)
4. Compares against the minimum threshold ($3,500)

### Module Detection

#### Freshie Module
When a large trade is detected:
1. Extracts trader addresses from the event
2. Calls Polymarket API: `GET /traded?user={address}`
3. Checks if `traded` count < 10
4. Sends Telegram notification to Freshies channel if conditions are met

#### Pro Module
When a large trade is detected:
1. Checks if trader is in the `topProfits` list (from `src/data/topProfits.json`)
2. If not in top profits, calculates winrate:
   - Fetches all closed positions using `GET /closed-positions?user={address}` with pagination
   - Calculates winrate: `(successful trades / total trades) * 100`
   - Successful trade = `curPrice === 1`
3. Pro criteria: Either in top profits OR (USDC amount ≥ $1000 AND winrate ≥ 70%)
4. Sends Telegram notification to Pro channel if conditions are met

### API Reference
- **Polymarket API**: [Get total markets a user has traded](https://docs.polymarket.com/api-reference/misc/get-total-markets-a-user-has-traded)
- **Polymarket API**: [Get closed positions for a user](https://docs.polymarket.com/api-reference/core/get-closed-positions-for-a-user)
- **Contract**: [Polymarket Exchange on PolygonScan](https://polygonscan.com/address/0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E)

## Configuration Options

| Variable | Description | Default |
|----------|-------------|---------|
| `MIN_TRADE_AMOUNT_USDC` | Minimum USDC amount to trigger alerts | 3500 |
| `MAX_MARKET_PARTICIPATIONS` | Maximum markets for "Freshie" status | 10 |
| `POLYGON_WS_URL` | Polygon WebSocket RPC endpoint | wss://polygon-rpc.com |
| `POLYGON_RPC_URL` | Polygon HTTP RPC endpoint (fallback) | https://polygon-rpc.com |

## Telegram Notification Formats

### Freshie Alert Format
```
🟢 [Market Name](https://polymarket.com/event/market-slug)
65% | 5250 USDC
```

### Pro Alert Format

#### Top Profit Trader (Rank 58)
```
🏆 5️⃣8️⃣. [Market Name](https://polymarket.com/event/market-slug)
65% | 5250 USDC
```

#### High Winrate Trader
```
🎖️ [Market Name](https://polymarket.com/event/market-slug)
65% | 5250 USDC
```

## Troubleshooting

### Common Issues

1. **"Telegram not configured"**: Check your `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`
2. **RPC connection errors**: Try alternative RPC endpoints
3. **API rate limits**: The Polymarket API has rate limits; the listener includes error handling

### Alternative RPC Endpoints

```env
# Primary WebSocket
POLYGON_WS_URL=wss://polygon-rpc.com

# Alternative WebSocket endpoints
POLYGON_WS_URL=wss://rpc.ankr.com/polygon
POLYGON_WS_URL=wss://polygon-mainnet.chainstacklabs.com
POLYGON_WS_URL=wss://polygon.llamarpc.com

# HTTP fallback (same providers)
POLYGON_RPC_URL=https://polygon-rpc.com
POLYGON_RPC_URL=https://rpc.ankr.com/polygon
POLYGON_RPC_URL=https://polygon-mainnet.chainstacklabs.com
POLYGON_RPC_URL=https://polygon.llamarpc.com
```

### Why WebSocket vs HTTP?

- **WebSocket (WSS)**: Real-time event streaming, instant notifications, persistent connection
- **HTTP**: Polling-based, higher latency, more resource intensive for event listening
- **Best Practice**: Use WebSocket for event listening, HTTP for API calls

## Security Notes

- Never commit your `.env` file to version control
- Keep your Telegram bot token secure
- Consider using environment variables in production
- The listener only reads blockchain data and doesn't require private keys

## License

MIT
