import { ContractEventPayload, ethers, EventLog } from "ethers";
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import {
  Config,
  OrdersMatchedEvent,
  TradeAnalysis,
  ExchangeType,
  TraderRole,
  PolymarketListenerError,
  WebSocketConnectionError,
  ApiError,
  ORDERS_MATCHED_ABI,
  USDC_ADDRESS,
  USDC_DECIMALS,
  DEFAULT_CONFIG,
} from "./types";
import { FreshiesModule } from "./modules/FreshiesModule";
import { ProModule } from "./modules/ProModule";

// Load environment variables
dotenv.config();

// Configuration with type safety
const CONFIG: Config = {
  POLYGON_WS_URL: process.env.POLYGON_WS_URL ?? DEFAULT_CONFIG.POLYGON_WS_URL!,
  POLYGON_RPC_URL: process.env.POLYGON_RPC_URL ?? DEFAULT_CONFIG.POLYGON_RPC_URL!,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN!,
  TELEGRAM_FRESHIE_CHAT_ID: process.env.TELEGRAM_FRESHIE_CHAT_ID!,
  TELEGRAM_PRO_CHAT_ID: process.env.TELEGRAM_PRO_CHAT_ID!,
  POLYMARKET_DATA_API_URL: DEFAULT_CONFIG.POLYMARKET_DATA_API_URL!,
  POLYMARKET_GAMMA_API_URL: DEFAULT_CONFIG.POLYMARKET_GAMMA_API_URL!,
  EXCHANGE_CONTRACT: process.env.EXCHANGE_CONTRACT ?? DEFAULT_CONFIG.EXCHANGE_CONTRACT!,
  CTF_EXCHANGE_CONTRACT: process.env.CTF_EXCHANGE_CONTRACT ?? DEFAULT_CONFIG.CTF_EXCHANGE_CONTRACT!,
  MIN_TRADE_AMOUNT_USDC: parseInt(process.env.MIN_TRADE_AMOUNT_USDC ?? DEFAULT_CONFIG.MIN_TRADE_AMOUNT_USDC!.toString()),
  MAX_MARKET_PARTICIPATIONS: parseInt(process.env.MAX_MARKET_PARTICIPATIONS ?? DEFAULT_CONFIG.MAX_MARKET_PARTICIPATIONS!.toString()),
};

class PolymarketListener {
  private wsProvider: ethers.WebSocketProvider;
  private readonly httpProvider: ethers.JsonRpcProvider;
  private readonly telegramBot: TelegramBot | null;
  private readonly freshiesModule: FreshiesModule;
  private readonly proModule: ProModule;
  private processedTrades: Set<string>;
  private reconnectAttempts: number;
  private readonly maxReconnectAttempts: number = 10;
  private heartbeatInterval?: NodeJS.Timeout;
  private lastHeartbeat: number = Date.now();
  private readonly heartbeatTimeout: number = 60000; // 60 seconds

  constructor() {
    // Use WebSocket provider for real-time event listening
    this.wsProvider = new ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
    // Keep HTTP provider for API calls
    this.httpProvider = new ethers.JsonRpcProvider(CONFIG.POLYGON_RPC_URL);
    this.telegramBot = CONFIG.TELEGRAM_BOT_TOKEN ? new TelegramBot(CONFIG.TELEGRAM_BOT_TOKEN) : null;
    
    // Initialize modules
    this.freshiesModule = new FreshiesModule(CONFIG, this.telegramBot);
    this.proModule = new ProModule(CONFIG, this.telegramBot);
    
    this.processedTrades = new Set<string>(); // To avoid duplicate processing
    this.reconnectAttempts = 0;
  }

  async start(): Promise<void> {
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
  private async setupWebSocketHandlers() {
    try {
      // Wait until provider is ready
      await this.wsProvider.ready;
      console.log("🔌 WebSocket connected successfully!");
      this.reconnectAttempts = 0;
    } catch (err) {
      console.error("❌ Failed to connect provider:", err);
      this.handleReconnect();
      return;
    }

    // Fires when connected or reconnected to a network
    this.wsProvider.on("network", (network) => {
      console.log(`📡 Connected to network: ${network.name} (chainId=${network.chainId})`);
      this.reconnectAttempts = 0;
      this.lastHeartbeat = Date.now();
    });

    // Fires on provider-level errors
    this.wsProvider.on("error", (err) => {
      console.error("⚠️ Provider error:", err);
      this.handleReconnect();
    });

    // Handle WebSocket close using the underlying WebSocket
    const ws = (this.wsProvider as any).websocket;
    if (ws && typeof ws.addEventListener === 'function') {
      ws.addEventListener('close', (event: CloseEvent) => {
        console.warn('WebSocket connection closed', { 
          code: event.code, 
          reason: event.reason,
          wasClean: event.wasClean
        });
        this.handleReconnect();
      });
    }

    // Start heartbeat monitoring
    this.startHeartbeat();
  }

  private startHeartbeat(): void {
    // Clear existing heartbeat if any
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    // Check connection health every 30 seconds
    this.heartbeatInterval = setInterval(async () => {
      try {
        const now = Date.now();
        const timeSinceLastHeartbeat = now - this.lastHeartbeat;

        // If no activity for too long, test the connection
        if (timeSinceLastHeartbeat > this.heartbeatTimeout) {
          console.warn('No WebSocket activity detected, testing connection...', {
            timeSinceLastHeartbeat: timeSinceLastHeartbeat / 1000 + 's'
          });

          // Test connection by getting block number
          if (this.wsProvider) {
            try {
              await this.wsProvider.getBlockNumber();
              this.lastHeartbeat = Date.now();
              console.log('WebSocket connection test successful');
            } catch (error) {
              console.error('WebSocket connection test failed', error);
              this.handleReconnect();
            }
          }
        } else {
          // Connection is healthy, just update heartbeat
          this.lastHeartbeat = Date.now();
        }
      } catch (error) {
        console.error('Heartbeat check error', error);
        this.handleReconnect();
      }
    }, 30000); // Check every 30 seconds
  }

  private async handleReconnect(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new WebSocketConnectionError("Max reconnection attempts reached", this.reconnectAttempts);
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000); // Exponential backoff, max 30s

    console.log(`🔄 Attempting to reconnect in ${delay / 1000}s... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);

    // Clear heartbeat
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      delete this.heartbeatInterval;
    }

    setTimeout(async () => {
      try {
        await this.wsProvider.destroy();
        this.wsProvider = new ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
        this.setupWebSocketHandlers();
        await this.setupEventListeners();
      } catch (error) {
        console.error("❌ Reconnection failed:", error);
        this.handleReconnect();
      }
    }, delay);
  }

  private async setupEventListeners(): Promise<void> {
    try {
      // Main exchange contract
      const exchangeContract = new ethers.Contract(CONFIG.EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, this.wsProvider);

      // CTF exchange contract
      const ctfExchangeContract = new ethers.Contract(CONFIG.CTF_EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, this.wsProvider);

      console.log(`📡 Listening to OrdersMatched events on:`);
      console.log(`   Main Exchange: ${CONFIG.EXCHANGE_CONTRACT}`);
      console.log(`   CTF Exchange: ${CONFIG.CTF_EXCHANGE_CONTRACT}`);

      // Set up event listeners with proper typing
      exchangeContract.on(
        "OrdersMatched",
        (
          takerOrderHash: string,
          takerOrderMaker: string,
          makerAssetId: bigint,
          takerAssetId: bigint,
          makerAmountFilled: bigint,
          takerAmountFilled: bigint,
          event: ContractEventPayload
        ) => {
          this.lastHeartbeat = Date.now(); // Update heartbeat on event
          this.handleOrdersMatched(
            "Main Exchange",
            takerOrderHash,
            takerOrderMaker,
            makerAssetId,
            takerAssetId,
            makerAmountFilled,
            takerAmountFilled,
            event.log.transactionHash
          );
        }
      );

      ctfExchangeContract.on(
        "OrdersMatched",
        (
          takerOrderHash: string,
          takerOrderMaker: string,
          makerAssetId: bigint,
          takerAssetId: bigint,
          makerAmountFilled: bigint,
          takerAmountFilled: bigint,
          event: ContractEventPayload
        ) => {
          this.lastHeartbeat = Date.now(); // Update heartbeat on event
          this.handleOrdersMatched(
            "CTF Exchange", 
            takerOrderHash, 
            takerOrderMaker, 
            makerAssetId, 
            takerAssetId, 
            makerAmountFilled, 
            takerAmountFilled,
            event.log.transactionHash
          );
        }
      );

      console.log("✅ Event listeners set up successfully!");
    } catch (error) {
      console.error("❌ Error setting up event listeners:", error);
      this.handleReconnect();
    }
  }

  private async handleOrdersMatched(
    exchangeType: ExchangeType,
    takerOrderHash: string,
    takerOrderMaker: string,
    makerAssetId: bigint,
    takerAssetId: bigint,
    makerAmountFilled: bigint,
    takerAmountFilled: bigint,
    transactionHash: string
  ): Promise<void> {
    try {
      // Create unique trade identifier to avoid duplicates
      const tradeId = takerOrderHash;
      if (this.processedTrades.has(tradeId)) {
        return;
      }
      this.processedTrades.add(tradeId);

      // Analyze the trade
      const tradeAnalysis = this.analyzeTrade(makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);

      // Check both Freshies and Pro modules
      const [isFreshie, isPro] = await Promise.all([
        this.freshiesModule.checkAndNotifyFreshie(takerOrderMaker, tradeAnalysis, exchangeType, "Taker", transactionHash),
        this.proModule.checkAndNotifyPro(takerOrderMaker, tradeAnalysis, exchangeType, "Taker", transactionHash)
      ]);

      if (isFreshie || isPro) {
        console.log(`✅ Alert sent for trader: ${takerOrderMaker}`);
      }
    } catch (error) {
      console.error("❌ Error handling OrdersMatched event:", error);
    }
  }

  private analyzeTrade(makerAssetId: bigint, takerAssetId: bigint, makerAmountFilled: bigint, takerAmountFilled: bigint): TradeAnalysis {
    const usdcAmount = this.getUSDCAmount(makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);

    // Determine which asset is the token (not USDC)
    const tokenAssetId = makerAssetId.toString() === "0" ? takerAssetId : makerAssetId;
    const tokenAmount =
      makerAssetId.toString() === "0"
        ? parseFloat(ethers.formatUnits(takerAmountFilled, 6)) // Assuming 6 decimals for tokens
        : parseFloat(ethers.formatUnits(makerAmountFilled, 6));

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

  private getUSDCAmount(makerAssetId: bigint, takerAssetId: bigint, makerAmountFilled: bigint, takerAmountFilled: bigint): number {
    // Check if maker is selling USDC (assetId = 0)
    if (makerAssetId.toString() === "0") {
      return parseFloat(ethers.formatUnits(makerAmountFilled, USDC_DECIMALS));
    }

    // Check if taker is buying USDC (assetId = 0)
    if (takerAssetId.toString() === "0") {
      return parseFloat(ethers.formatUnits(takerAmountFilled, USDC_DECIMALS));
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
