# Database Schema Documentation

## Overview

This project uses a comprehensive PostgreSQL database with Prisma ORM to track all Polymarket trading activity, trader statistics, and market analytics.

## Database Models

### 1. TopProfitTrader
Stores information about top profit traders from Polymarket's profit API.

```sql
CREATE TABLE top_profit_traders (
  id TEXT PRIMARY KEY,
  address TEXT UNIQUE NOT NULL,
  rank INTEGER NOT NULL,
  total_pnl DECIMAL NOT NULL,
  pseudonym TEXT,
  name TEXT,
  bio TEXT,
  profile_image TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

**Fields:**
- `id`: Unique identifier (CUID)
- `address`: Wallet address (unique)
- `rank`: Ranking position (1-100)
- `totalPnl`: Total profit/loss amount
- `pseudonym`: Generated pseudonym
- `name`: Display name
- `bio`: Bio text
- `profileImage`: Profile image URL

### 2. Market
Stores market information for each trading pair.

```sql
CREATE TABLE markets (
  id TEXT PRIMARY KEY,
  asset_id TEXT UNIQUE NOT NULL,
  question TEXT NOT NULL,
  url TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

**Fields:**
- `id`: Unique identifier (CUID)
- `assetId`: Polymarket asset ID (unique)
- `question`: Market question/title
- `url`: Market URL

### 3. Trade
Stores individual trade records with full details.

```sql
CREATE TABLE trades (
  id TEXT PRIMARY KEY,
  transaction_hash TEXT,
  trader_address TEXT NOT NULL,
  usdc_amount DECIMAL NOT NULL,
  token_amount DECIMAL NOT NULL,
  odds INTEGER NOT NULL,
  is_buy BOOLEAN NOT NULL,
  exchange_type TEXT NOT NULL,
  trader_role TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  market_id TEXT REFERENCES markets(id),
  top_profit_trader_id TEXT REFERENCES top_profit_traders(id),
  alert_type TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
```

**Fields:**
- `id`: Unique identifier (CUID)
- `transactionHash`: PolygonScan transaction hash
- `traderAddress`: Trader's wallet address
- `usdcAmount`: USDC amount traded
- `tokenAmount`: Token amount traded
- `odds`: Calculated odds percentage
- `isBuy`: Whether it's a buy or sell
- `exchangeType`: "Main Exchange" or "CTF Exchange"
- `traderRole`: "Taker" or "Maker"
- `assetId`: Polymarket asset ID
- `marketId`: Reference to Market
- `topProfitTraderId`: Reference to TopProfitTrader (if applicable)
- `alertType`: Alert type (FRESHIE, TOP_PROFIT, HIGH_WINRATE, REGULAR)

### 4. MarketStats
Aggregated statistics for each market.

```sql
CREATE TABLE market_stats (
  id TEXT PRIMARY KEY,
  market_id TEXT UNIQUE REFERENCES markets(id),
  total_trades INTEGER DEFAULT 0,
  total_volume DECIMAL DEFAULT 0,
  last_trade_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

**Fields:**
- `id`: Unique identifier (CUID)
- `marketId`: Reference to Market (unique)
- `totalTrades`: Total number of trades
- `totalVolume`: Total USDC volume
- `lastTradeAt`: Timestamp of last trade

### 5. TraderStats
Aggregated statistics for each trader.

```sql
CREATE TABLE trader_stats (
  id TEXT PRIMARY KEY,
  trader_address TEXT UNIQUE NOT NULL,
  total_trades INTEGER DEFAULT 0,
  total_volume DECIMAL DEFAULT 0,
  winrate DECIMAL,
  total_pnl DECIMAL,
  last_trade_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

**Fields:**
- `id`: Unique identifier (CUID)
- `traderAddress`: Trader's wallet address (unique)
- `totalTrades`: Total number of trades
- `totalVolume`: Total USDC volume traded
- `winrate`: Calculated winrate percentage
- `totalPnl`: Total profit/loss
- `lastTradeAt`: Timestamp of last trade

## Alert Types

```typescript
enum AlertType {
  FRESHIE = 'FRESHIE',           // New traders with <10 market participations
  TOP_PROFIT = 'TOP_PROFIT',     // Traders in top profits list
  HIGH_WINRATE = 'HIGH_WINRATE', // Traders with 70%+ winrate and $1500+ trades
  REGULAR = 'REGULAR'            // Regular traders (not categorized)
}
```

## Database Operations

### Market Operations
- `getOrCreateMarket()`: Get or create market by asset ID
- `getTradeCountByMarket()`: Get trade count for a specific market

### Trade Operations
- `createTrade()`: Create new trade record with full details
- `getMarketAnalytics()`: Get comprehensive market analytics
- `getTraderAnalytics()`: Get comprehensive trader analytics

### Top Profit Traders
- `syncTopProfitTraders()`: Sync top 100 profit traders from API
- `getTopProfitTrader()`: Get trader by address

### Statistics
- `updateMarketStats()`: Update market statistics
- `updateTraderStats()`: Update trader statistics
- `updateTraderWinrate()`: Update trader winrate
- `updateTraderPnl()`: Update trader PnL

## Data Flow

1. **Trade Detection**: WebSocket detects new trade
2. **Market Creation**: Market is created/updated in database
3. **Trader Analysis**: Trader is analyzed for alerts
4. **Trade Storage**: Trade is stored with full details
5. **Statistics Update**: Market and trader stats are updated
6. **Notification**: Alert is sent if criteria met

## Future-Proof Design

This schema is designed to be future-proof with:

- **Comprehensive Trade Data**: All trade details stored for analysis
- **Flexible Alert Types**: Easy to add new trader categories
- **Rich Analytics**: Built-in statistics for markets and traders
- **Scalable Relations**: Proper foreign key relationships
- **Audit Trail**: Created/updated timestamps on all records
- **Extensible**: Easy to add new fields and models

## Setup

1. Set up PostgreSQL database
2. Update `DATABASE_URL` in `.env`
3. Run `npm run db:push` to create tables
4. Run `npm run db:generate` to generate Prisma client
5. Run `npm run update-top-profits` to sync top traders

## Analytics Queries

### Top Markets by Volume
```sql
SELECT m.question, ms.total_volume, ms.total_trades
FROM markets m
JOIN market_stats ms ON m.id = ms.market_id
ORDER BY ms.total_volume DESC
LIMIT 10;
```

### Top Traders by Volume
```sql
SELECT ts.trader_address, ts.total_volume, ts.total_trades, ts.winrate
FROM trader_stats ts
ORDER BY ts.total_volume DESC
LIMIT 10;
```

### Recent Trades
```sql
SELECT t.*, m.question, tpt.name
FROM trades t
JOIN markets m ON t.market_id = m.id
LEFT JOIN top_profit_traders tpt ON t.top_profit_trader_id = tpt.id
ORDER BY t.created_at DESC
LIMIT 100;
```
