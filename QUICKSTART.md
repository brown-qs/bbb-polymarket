# Quick Start Guide 🚀

## 1. Setup Configuration

Run the interactive setup script:

```bash
npm run setup
```

This will guide you through configuring:
- Telegram Bot Token
- Telegram Chat ID  
- Polygon RPC URL
- Trade amount thresholds

## 2. Test Connections

Test the WebSocket connection:

```bash
npm run test-websocket
```

Test the Polymarket API connection:

```bash
npm run test-api
```

## 3. Start the Listener

```bash
npm start
```

## 4. Monitor Output

You should see output like:

```
🚀 Starting Polymarket Freshie Listener...
📊 Monitoring trades >= $3500 USDC
👶 Looking for traders with < 10 market participations
📱 Telegram notifications: Enabled
🔌 WebSocket URL: wss://polygon-rpc.com
🔌 WebSocket connected successfully!
📡 Listening to OrdersMatched events on:
   Main Exchange: 0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E
   CTF Exchange: 0xc5d563a36ae78145c45a50134d48a1215220f80a
✅ Event listeners set up successfully!
```

## 5. Telegram Setup (if not done)

1. Message [@BotFather](https://t.me/botfather) on Telegram
2. Create a new bot with `/newbot`
3. Get your bot token
4. Get your chat ID from [@userinfobot](https://t.me/userinfobot)
5. Add the bot to your channel/group
6. Update your `.env` file with the token and chat ID

## Troubleshooting

- **"Telegram not configured"**: Check your bot token and chat ID
- **RPC errors**: Try alternative RPC endpoints in `.env`
- **No events**: The listener is working, just waiting for trades

## Development Mode

For development with auto-restart:

```bash
npm run dev
```
