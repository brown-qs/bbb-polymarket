"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const ethers_1 = require("ethers");
const node_telegram_bot_api_1 = __importDefault(require("node-telegram-bot-api"));
const dotenv_1 = __importDefault(require("dotenv"));
const types_1 = require("./types");
const FreshiesModule_1 = require("./modules/FreshiesModule");
const ProModule_1 = require("./modules/ProModule");
// Load environment variables
dotenv_1.default.config();
// Configuration with type safety
const CONFIG = {
    POLYGON_WS_URL: process.env.POLYGON_WS_URL ?? types_1.DEFAULT_CONFIG.POLYGON_WS_URL,
    POLYGON_RPC_URL: process.env.POLYGON_RPC_URL ?? types_1.DEFAULT_CONFIG.POLYGON_RPC_URL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    POLYMARKET_DATA_API_URL: types_1.DEFAULT_CONFIG.POLYMARKET_DATA_API_URL,
    POLYMARKET_GAMMA_API_URL: types_1.DEFAULT_CONFIG.POLYMARKET_GAMMA_API_URL,
    EXCHANGE_CONTRACT: process.env.EXCHANGE_CONTRACT ?? types_1.DEFAULT_CONFIG.EXCHANGE_CONTRACT,
    CTF_EXCHANGE_CONTRACT: process.env.CTF_EXCHANGE_CONTRACT ?? types_1.DEFAULT_CONFIG.CTF_EXCHANGE_CONTRACT,
    MIN_TRADE_AMOUNT_USDC: parseInt(process.env.MIN_TRADE_AMOUNT_USDC ?? types_1.DEFAULT_CONFIG.MIN_TRADE_AMOUNT_USDC.toString()),
    MAX_MARKET_PARTICIPATIONS: parseInt(process.env.MAX_MARKET_PARTICIPATIONS ?? types_1.DEFAULT_CONFIG.MAX_MARKET_PARTICIPATIONS.toString()),
};
class PolymarketListener {
    wsProvider;
    httpProvider;
    telegramBot;
    freshiesModule;
    proModule;
    processedTrades;
    reconnectAttempts;
    maxReconnectAttempts = 10;
    constructor() {
        // Use WebSocket provider for real-time event listening
        this.wsProvider = new ethers_1.ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
        // Keep HTTP provider for API calls
        this.httpProvider = new ethers_1.ethers.JsonRpcProvider(CONFIG.POLYGON_RPC_URL);
        this.telegramBot = CONFIG.TELEGRAM_BOT_TOKEN ? new node_telegram_bot_api_1.default(CONFIG.TELEGRAM_BOT_TOKEN) : null;
        // Initialize modules
        this.freshiesModule = new FreshiesModule_1.FreshiesModule(CONFIG, this.telegramBot);
        this.proModule = new ProModule_1.ProModule(CONFIG, this.telegramBot, process.env.PRO_TELEGRAM_CHAT_ID || CONFIG.TELEGRAM_CHAT_ID);
        this.processedTrades = new Set(); // To avoid duplicate processing
        this.reconnectAttempts = 0;
    }
    async start() {
        console.log("🚀 Starting Polymarket Alert System...");
        console.log(`📊 Monitoring trades >= $${CONFIG.MIN_TRADE_AMOUNT_USDC} USDC`);
        console.log(`👶 Freshies: Looking for traders with < ${CONFIG.MAX_MARKET_PARTICIPATIONS} market participations`);
        console.log(`💎 Pro: Looking for top profit traders OR traders with $1000+ trades and 70%+ winrate`);
        console.log(`📱 Telegram notifications: ${this.telegramBot ? "Enabled" : "Disabled"}`);
        console.log(`🔌 WebSocket URL: ${CONFIG.POLYGON_WS_URL}`);
        // Set up WebSocket connection handling
        this.setupWebSocketHandlers();
        // Listen to both exchange contracts
        await this.setupEventListeners();
    }
    async setupWebSocketHandlers() {
        try {
            // Wait until provider is ready
            await this.wsProvider.ready;
            console.log("🔌 WebSocket connected successfully!");
            this.reconnectAttempts = 0;
        }
        catch (err) {
            console.error("❌ Failed to connect provider:", err);
            this.handleReconnect();
            return;
        }
        // Fires when connected or reconnected to a network
        this.wsProvider.on("network", (network) => {
            console.log(`📡 Connected to network: ${network.name} (chainId=${network.chainId})`);
            this.reconnectAttempts = 0;
        });
        // Fires on provider-level errors
        this.wsProvider.on("error", (err) => {
            console.error("⚠️ Provider error:", err);
            this.handleReconnect();
        });
    }
    async handleReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            throw new types_1.WebSocketConnectionError("Max reconnection attempts reached", this.reconnectAttempts);
        }
        this.reconnectAttempts++;
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000); // Exponential backoff, max 30s
        console.log(`🔄 Attempting to reconnect in ${delay / 1000}s... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        setTimeout(async () => {
            try {
                await this.wsProvider.destroy();
                this.wsProvider = new ethers_1.ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
                this.setupWebSocketHandlers();
                await this.setupEventListeners();
            }
            catch (error) {
                console.error("❌ Reconnection failed:", error);
                this.handleReconnect();
            }
        }, delay);
    }
    async setupEventListeners() {
        try {
            // Main exchange contract
            const exchangeContract = new ethers_1.ethers.Contract(CONFIG.EXCHANGE_CONTRACT, types_1.ORDERS_MATCHED_ABI, this.wsProvider);
            // CTF exchange contract
            const ctfExchangeContract = new ethers_1.ethers.Contract(CONFIG.CTF_EXCHANGE_CONTRACT, types_1.ORDERS_MATCHED_ABI, this.wsProvider);
            console.log(`📡 Listening to OrdersMatched events on:`);
            console.log(`   Main Exchange: ${CONFIG.EXCHANGE_CONTRACT}`);
            console.log(`   CTF Exchange: ${CONFIG.CTF_EXCHANGE_CONTRACT}`);
            // Set up event listeners with proper typing
            exchangeContract.on("OrdersMatched", (takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled) => {
                this.handleOrdersMatched("Main Exchange", takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);
            });
            ctfExchangeContract.on("OrdersMatched", (takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled) => {
                this.handleOrdersMatched("CTF Exchange", takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);
            });
            console.log("✅ Event listeners set up successfully!");
        }
        catch (error) {
            console.error("❌ Error setting up event listeners:", error);
            this.handleReconnect();
        }
    }
    async handleOrdersMatched(exchangeType, takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled) {
        try {
            // Create unique trade identifier to avoid duplicates
            const tradeId = takerOrderHash;
            if (this.processedTrades.has(tradeId)) {
                return;
            }
            this.processedTrades.add(tradeId);
            console.log(`\n🔔 New OrdersMatched event from ${exchangeType}`);
            console.log(`   Taker Order Hash: ${takerOrderHash}`);
            console.log(`   Taker Order Maker: ${takerOrderMaker}`);
            console.log(`   Maker Asset ID: ${makerAssetId.toString()}`);
            console.log(`   Taker Asset ID: ${takerAssetId.toString()}`);
            // Analyze the trade
            const tradeAnalysis = this.analyzeTrade(makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);
            console.log(`💰 Trade detected: $${tradeAnalysis.usdcAmount} USDC`);
            // Check both Freshies and Pro modules
            const [isFreshie, isPro] = await Promise.all([
                this.freshiesModule.checkAndNotifyFreshie(takerOrderMaker, tradeAnalysis, exchangeType, "Taker"),
                this.proModule.checkAndNotifyPro(takerOrderMaker, tradeAnalysis, exchangeType, "Taker")
            ]);
            if (isFreshie || isPro) {
                console.log(`✅ Alert sent for trader: ${takerOrderMaker}`);
            }
        }
        catch (error) {
            console.error("❌ Error handling OrdersMatched event:", error);
        }
    }
    analyzeTrade(makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled) {
        const usdcAmount = this.getUSDCAmount(makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);
        // Determine which asset is the token (not USDC)
        const tokenAssetId = makerAssetId.toString() === "0" ? takerAssetId : makerAssetId;
        const tokenAmount = makerAssetId.toString() === "0"
            ? parseFloat(ethers_1.ethers.formatUnits(takerAmountFilled, 6)) // Assuming 6 decimals for tokens
            : parseFloat(ethers_1.ethers.formatUnits(makerAmountFilled, 6));
        // Determine if this is a buy (buying tokens with USDC) or sell (selling tokens for USDC)
        const isBuy = makerAssetId.toString() === "0"; // If maker is selling USDC, taker is buying tokens
        return {
            usdcAmount,
            isLargeTrade: usdcAmount >= CONFIG.MIN_TRADE_AMOUNT_USDC,
            traders: {
                leftMaker: "", // Will be filled by caller
                rightMaker: "", // Will be filled by caller
            },
            tokenAmount,
            assetId: tokenAssetId.toString(),
            isBuy,
        };
    }
    getUSDCAmount(makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled) {
        // Check if maker is selling USDC (assetId = 0)
        if (makerAssetId.toString() === "0") {
            return parseFloat(ethers_1.ethers.formatUnits(makerAmountFilled, types_1.USDC_DECIMALS));
        }
        // Check if taker is buying USDC (assetId = 0)
        if (takerAssetId.toString() === "0") {
            return parseFloat(ethers_1.ethers.formatUnits(takerAmountFilled, types_1.USDC_DECIMALS));
        }
        return 0; // No USDC involved
    }
}
// Start the listener
const listener = new PolymarketListener();
listener.start().catch((error) => {
    console.error("❌ Fatal error:", error);
    process.exit(1);
});
// Graceful shutdown
process.on("SIGINT", () => {
    console.log("\n👋 Shutting down Polymarket Alert System...");
    process.exit(0);
});
process.on("SIGTERM", () => {
    console.log("\n👋 Shutting down Polymarket Alert System...");
    process.exit(0);
});
//# sourceMappingURL=index.js.map