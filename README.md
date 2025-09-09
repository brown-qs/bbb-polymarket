# Polymarket Freshie Listener 🚨

A real-time listener that monitors Polymarket for large trades (≥$3,500 USDC) executed by "Freshie" traders - users who have participated in fewer than 10 markets.

## Features

- 🔍 **Real-time Monitoring**: Listens to `OrdersMatched` events on both Polymarket exchange contracts using WebSocket connections
- 💰 **Large Trade Detection**: Filters trades ≥$3,500 USDC
- 👶 **Freshie Detection**: Identifies traders with <10 market participations using Polymarket API
- 📱 **Telegram Notifications**: Instant alerts when a Freshie makes a large trade
- 🛡️ **Duplicate Prevention**: Avoids processing the same trade multiple times
- 🔄 **Multi-Contract Support**: Monitors both main exchange and CTF exchange contracts
- 🔌 **WebSocket Reliability**: Automatic reconnection with exponential backoff
- ⚡ **Low Latency**: Real-time event notifications (not polling)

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
TELEGRAM_CHAT_ID=your_telegram_chat_id_here

# Polymarket API
POLYMARKET_API_URL=https://gamma-api.polymarket.com

# Contract Addresses (default values)
EXCHANGE_CONTRACT=0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E
CTF_EXCHANGE_CONTRACT=0xc5d563a36ae78145c45a50134d48a1215220f80a

# Configuration
MIN_TRADE_AMOUNT_USDC=3500
MAX_MARKET_PARTICIPATIONS=10
```

### 3. Telegram Bot Setup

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

### Freshie Detection
When a large trade is detected:
1. Extracts trader addresses from the event
2. Calls Polymarket API: `GET /traded?user={address}`
3. Checks if `traded` count < 10
4. Sends Telegram notification if conditions are met

### API Reference
- **Polymarket API**: [Get total markets a user has traded](https://docs.polymarket.com/api-reference/misc/get-total-markets-a-user-has-traded)
- **Contract**: [Polymarket Exchange on PolygonScan](https://polygonscan.com/address/0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E)

## Configuration Options

| Variable | Description | Default |
|----------|-------------|---------|
| `MIN_TRADE_AMOUNT_USDC` | Minimum USDC amount to trigger alerts | 3500 |
| `MAX_MARKET_PARTICIPATIONS` | Maximum markets for "Freshie" status | 10 |
| `POLYGON_WS_URL` | Polygon WebSocket RPC endpoint | wss://polygon-rpc.com |
| `POLYGON_RPC_URL` | Polygon HTTP RPC endpoint (fallback) | https://polygon-rpc.com |

## Telegram Notification Format

```
🚨 **FRESHIE ALERT!** 🚨

👶 **New Trader Detected**
📍 Address: `0x1234...5678`
📊 Markets Participated: **3**
💰 Trade Amount: **$5,250 USDC**
🏪 Exchange: Main Exchange
👤 Role: Left Maker

🔗 [View on PolygonScan](https://polygonscan.com/address/0x1234...5678)
⏰ 12/8/2024, 3:45:23 PM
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
