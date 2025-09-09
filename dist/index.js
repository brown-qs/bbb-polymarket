import { ethers } from 'ethers';
import axios from 'axios';
import TelegramBot from 'node-telegram-bot-api';
import dotenv from 'dotenv';
import { WebSocketConnectionError, ApiError, ORDERS_MATCHED_ABI, USDC_DECIMALS, DEFAULT_CONFIG } from './types/index.js';
// Load environment variables
dotenv.config();
// Configuration with type safety
const CONFIG = {
    POLYGON_WS_URL: process.env.POLYGON_WS_URL ?? DEFAULT_CONFIG.POLYGON_WS_URL,
    POLYGON_RPC_URL: process.env.POLYGON_RPC_URL ?? DEFAULT_CONFIG.POLYGON_RPC_URL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN ?? DEFAULT_CONFIG.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID ?? DEFAULT_CONFIG.TELEGRAM_CHAT_ID,
    POLYMARKET_API_URL: process.env.POLYMARKET_API_URL ?? DEFAULT_CONFIG.POLYMARKET_API_URL,
    EXCHANGE_CONTRACT: process.env.EXCHANGE_CONTRACT ?? DEFAULT_CONFIG.EXCHANGE_CONTRACT,
    CTF_EXCHANGE_CONTRACT: process.env.CTF_EXCHANGE_CONTRACT ?? DEFAULT_CONFIG.CTF_EXCHANGE_CONTRACT,
    MIN_TRADE_AMOUNT_USDC: parseInt(process.env.MIN_TRADE_AMOUNT_USDC ?? DEFAULT_CONFIG.MIN_TRADE_AMOUNT_USDC.toString()),
    MAX_MARKET_PARTICIPATIONS: parseInt(process.env.MAX_MARKET_PARTICIPATIONS ?? DEFAULT_CONFIG.MAX_MARKET_PARTICIPATIONS.toString()),
};
class PolymarketListener {
    wsProvider;
    httpProvider;
    telegramBot;
    processedTrades;
    reconnectAttempts;
    maxReconnectAttempts = 10;
    constructor() {
        // Use WebSocket provider for real-time event listening
        this.wsProvider = new ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
        // Keep HTTP provider for API calls
        this.httpProvider = new ethers.JsonRpcProvider(CONFIG.POLYGON_RPC_URL);
        this.telegramBot = CONFIG.TELEGRAM_BOT_TOKEN ? new TelegramBot(CONFIG.TELEGRAM_BOT_TOKEN) : null;
        this.processedTrades = new Set(); // To avoid duplicate processing
        this.reconnectAttempts = 0;
    }
    async start() {
        console.log('🚀 Starting Polymarket Freshie Listener...');
        console.log(`📊 Monitoring trades >= $${CONFIG.MIN_TRADE_AMOUNT_USDC} USDC`);
        console.log(`👶 Looking for traders with < ${CONFIG.MAX_MARKET_PARTICIPATIONS} market participations`);
        console.log(`📱 Telegram notifications: ${this.telegramBot ? 'Enabled' : 'Disabled'}`);
        console.log(`🔌 WebSocket URL: ${CONFIG.POLYGON_WS_URL}`);
        // Set up WebSocket connection handling
        this.setupWebSocketHandlers();
        // Listen to both exchange contracts
        await this.setupEventListeners();
    }
    setupWebSocketHandlers() {
        // Handle WebSocket connection events
        this.wsProvider.on('open', () => {
            console.log('🔌 WebSocket connected successfully!');
            this.reconnectAttempts = 0;
        });
        this.wsProvider.on('close', (code, reason) => {
            console.log(`🔌 WebSocket disconnected (${code}: ${reason})`);
            this.handleReconnect();
        });
        this.wsProvider.on('error', (error) => {
            console.error('🔌 WebSocket error:', error);
            this.handleReconnect();
        });
    }
    async handleReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            throw new WebSocketConnectionError('Max reconnection attempts reached', this.reconnectAttempts);
        }
        this.reconnectAttempts++;
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000); // Exponential backoff, max 30s
        console.log(`🔄 Attempting to reconnect in ${delay / 1000}s... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        setTimeout(async () => {
            try {
                await this.wsProvider.destroy();
                this.wsProvider = new ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
                this.setupWebSocketHandlers();
                await this.setupEventListeners();
            }
            catch (error) {
                console.error('❌ Reconnection failed:', error);
                this.handleReconnect();
            }
        }, delay);
    }
    async setupEventListeners() {
        try {
            // Main exchange contract
            const exchangeContract = new ethers.Contract(CONFIG.EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, this.wsProvider);
            // CTF exchange contract
            const ctfExchangeContract = new ethers.Contract(CONFIG.CTF_EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, this.wsProvider);
            console.log(`📡 Listening to OrdersMatched events on:`);
            console.log(`   Main Exchange: ${CONFIG.EXCHANGE_CONTRACT}`);
            console.log(`   CTF Exchange: ${CONFIG.CTF_EXCHANGE_CONTRACT}`);
            // Set up event listeners with proper typing
            exchangeContract.on('OrdersMatched', (leftOrderHash, rightOrderHash, leftMaker, rightMaker, ...args) => {
                this.handleOrdersMatched('Main Exchange', leftOrderHash, rightOrderHash, leftMaker, rightMaker, ...args);
            });
            ctfExchangeContract.on('OrdersMatched', (leftOrderHash, rightOrderHash, leftMaker, rightMaker, ...args) => {
                this.handleOrdersMatched('CTF Exchange', leftOrderHash, rightOrderHash, leftMaker, rightMaker, ...args);
            });
            console.log('✅ Event listeners set up successfully!');
        }
        catch (error) {
            console.error('❌ Error setting up event listeners:', error);
            this.handleReconnect();
        }
    }
    async handleOrdersMatched(exchangeType, leftOrderHash, rightOrderHash, leftMaker, rightMaker, ...args) {
        try {
            // Extract event parameters with proper typing
            const [leftMakerAssetId, rightMakerAssetId, leftMakerAmountFilled, rightMakerAmountFilled, leftMakerFeePaid, rightMakerFeePaid, leftTakerAssetId, rightTakerAssetId, leftTakerAmountFilled, rightTakerAmountFilled, leftTakerFeePaid, rightTakerFeePaid] = args;
            // Create unique trade identifier to avoid duplicates
            const tradeId = `${leftOrderHash}-${rightOrderHash}`;
            if (this.processedTrades.has(tradeId)) {
                return;
            }
            this.processedTrades.add(tradeId);
            console.log(`\n🔔 New OrdersMatched event from ${exchangeType}`);
            console.log(`   Left Maker: ${leftMaker}`);
            console.log(`   Right Maker: ${rightMaker}`);
            console.log(`   Left Maker Asset ID: ${leftMakerAssetId?.toString()}`);
            console.log(`   Right Maker Asset ID: ${rightMakerAssetId?.toString()}`);
            // Analyze the trade
            const tradeAnalysis = this.analyzeTrade(leftMakerAssetId, rightMakerAssetId, leftMakerAmountFilled, rightMakerAmountFilled, leftTakerAssetId, rightTakerAssetId, leftTakerAmountFilled, rightTakerAmountFilled);
            if (tradeAnalysis.isLargeTrade) {
                console.log(`💰 Large trade detected: $${tradeAnalysis.usdcAmount} USDC`);
                // Check both traders for "Freshie" status
                await this.checkAndNotifyFreshie(leftMaker, tradeAnalysis.usdcAmount, exchangeType, 'Left Maker');
                await this.checkAndNotifyFreshie(rightMaker, tradeAnalysis.usdcAmount, exchangeType, 'Right Maker');
            }
            else {
                console.log(`💸 Trade amount: $${tradeAnalysis.usdcAmount} USDC (below threshold)`);
            }
        }
        catch (error) {
            console.error('❌ Error handling OrdersMatched event:', error);
        }
    }
    analyzeTrade(leftMakerAssetId, rightMakerAssetId, leftMakerAmountFilled, rightMakerAmountFilled, leftTakerAssetId, rightTakerAssetId, leftTakerAmountFilled, rightTakerAmountFilled) {
        const usdcAmount = this.getUSDCAmount(leftMakerAssetId, rightMakerAssetId, leftMakerAmountFilled, rightMakerAmountFilled, leftTakerAssetId, rightTakerAssetId, leftTakerAmountFilled, rightTakerAmountFilled);
        return {
            usdcAmount,
            isLargeTrade: usdcAmount >= CONFIG.MIN_TRADE_AMOUNT_USDC,
            traders: {
                leftMaker: '', // Will be filled by caller
                rightMaker: '' // Will be filled by caller
            }
        };
    }
    getUSDCAmount(leftMakerAssetId, rightMakerAssetId, leftMakerAmountFilled, rightMakerAmountFilled, leftTakerAssetId, rightTakerAssetId, leftTakerAmountFilled, rightTakerAmountFilled) {
        // Check if maker is selling USDC (assetId = 0)
        if (leftMakerAssetId.toString() === '0') {
            return parseFloat(ethers.formatUnits(leftMakerAmountFilled, USDC_DECIMALS));
        }
        // Check if taker is buying USDC (assetId = 0)
        if (leftTakerAssetId.toString() === '0') {
            return parseFloat(ethers.formatUnits(leftTakerAmountFilled, USDC_DECIMALS));
        }
        // Check right side
        if (rightMakerAssetId.toString() === '0') {
            return parseFloat(ethers.formatUnits(rightMakerAmountFilled, USDC_DECIMALS));
        }
        if (rightTakerAssetId.toString() === '0') {
            return parseFloat(ethers.formatUnits(rightTakerAmountFilled, USDC_DECIMALS));
        }
        return 0; // No USDC involved
    }
    async checkAndNotifyFreshie(traderAddress, usdcAmount, exchangeType, traderRole) {
        try {
            console.log(`🔍 Checking trader: ${traderAddress} (${traderRole})`);
            const marketCount = await this.getTraderMarketCount(traderAddress);
            if (marketCount < CONFIG.MAX_MARKET_PARTICIPATIONS) {
                console.log(`👶 FRESHIE DETECTED! ${traderAddress} has only ${marketCount} market participations`);
                const notificationData = {
                    traderAddress,
                    usdcAmount,
                    marketCount,
                    exchangeType,
                    traderRole
                };
                await this.sendTelegramNotification(notificationData);
            }
            else {
                console.log(`👨‍💼 Experienced trader: ${traderAddress} (${marketCount} markets)`);
            }
        }
        catch (error) {
            console.error(`❌ Error checking trader ${traderAddress}:`, error);
        }
    }
    async getTraderMarketCount(traderAddress) {
        try {
            const response = await axios.get(`${CONFIG.POLYMARKET_API_URL}/traded`, {
                params: { user: traderAddress },
                timeout: 10000
            });
            return response.data.traded || 0;
        }
        catch (error) {
            if (axios.isAxiosError(error)) {
                throw new ApiError(`Failed to fetch market count for ${traderAddress}: ${error.message}`, error.response?.status);
            }
            throw new ApiError(`Unexpected error fetching market count for ${traderAddress}`);
        }
    }
    async sendTelegramNotification(data) {
        if (!this.telegramBot || !CONFIG.TELEGRAM_CHAT_ID) {
            console.log('📱 Telegram not configured, skipping notification');
            return;
        }
        try {
            const message = `🚨 **FRESHIE ALERT!** 🚨

👶 **New Trader Detected**
📍 Address: \`${data.traderAddress}\`
📊 Markets Participated: **${data.marketCount}**
💰 Trade Amount: **$${data.usdcAmount.toLocaleString()} USDC**
🏪 Exchange: ${data.exchangeType}
👤 Role: ${data.traderRole}

🔗 [View on PolygonScan](https://polygonscan.com/address/${data.traderAddress})
⏰ ${new Date().toLocaleString()}`;
            await this.telegramBot.sendMessage(CONFIG.TELEGRAM_CHAT_ID, message, {
                parse_mode: 'Markdown',
                disable_web_page_preview: true
            });
            console.log('📱 Telegram notification sent successfully!');
        }
        catch (error) {
            console.error('❌ Error sending Telegram notification:', error);
        }
    }
}
// Start the listener
const listener = new PolymarketListener();
listener.start().catch((error) => {
    console.error('❌ Fatal error:', error);
    process.exit(1);
});
// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n👋 Shutting down Polymarket Freshie Listener...');
    process.exit(0);
});
process.on('SIGTERM', () => {
    console.log('\n👋 Shutting down Polymarket Freshie Listener...');
    process.exit(0);
});
//# sourceMappingURL=index.js.map