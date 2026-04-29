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

// V1 contracts (pre-2026-04-28 migration). Still emit during the transition; listen to both.
const V1_EXCHANGE_CONTRACT = "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E";
const V1_CTF_EXCHANGE_CONTRACT = "0xc5d563a36ae78145c45a50134d48a1215220f80a";
const V1_ORDERS_MATCHED_ABI = require("./abi/exchange-v1.json");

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
  private processedTradesOrder: string[];
  private readonly maxProcessedTrades: number = 20000;
  private reconnectAttempts: number;
  private readonly maxReconnectAttempts: number = 10;
  private heartbeatInterval?: NodeJS.Timeout;
  private lastHeartbeat: number = Date.now();
  private readonly heartbeatTimeout: number = 60000; // 60 seconds
  private lastSeenBlock: number = 0;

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
    this.processedTradesOrder = [];
    this.reconnectAttempts = 0;
  }

  async start(): Promise<void> {
    console.log("🚀 Starting Polymarket Alert System...");
    console.log(`📊 Monitoring trades >= $${CONFIG.MIN_TRADE_AMOUNT_USDC} USDC`);
    console.log(`👶 Freshies: Looking for traders with < ${CONFIG.MAX_MARKET_PARTICIPATIONS} market participations`);
    console.log(`💎 Pro: Looking for top profit traders OR traders with $1000+ trades and 70%+ winrate`);
    console.log(`📱 Telegram notifications: ${this.telegramBot ? "Enabled" : "Disabled"}`);
    console.log(`🔌 WebSocket URL: ${CONFIG.POLYGON_WS_URL}`);

    // Set up WebSocket connection handling — must be awaited so the underlying WS is
    // open before Contract.on() registers filter subscriptions.
    await this.setupWebSocketHandlers();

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

    // Capture local refs so handlers attached to THIS provider don't fire after a reconnect swaps in a new one.
    const provider = this.wsProvider;

    // Fires on provider-level errors
    provider.on("error", (err) => {
      if (provider !== this.wsProvider) return; // stale provider; ignore
      console.error("⚠️ Provider error:", err);
      this.handleReconnect();
    });

    // Handle WebSocket close using the underlying WebSocket
    const ws = (provider as any).websocket;
    if (ws && typeof ws.addEventListener === 'function') {
      ws.addEventListener('close', (event: CloseEvent) => {
        if (provider !== this.wsProvider) return; // closed during a planned reconnect; ignore
        if (this.reconnecting) return;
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

    // Probe block forward-progress every 30s. If the WS subscription has died silently,
    // getBlockNumber will either error, time out, or return a stale value.
    this.heartbeatInterval = setInterval(async () => {
      try {
        const wsBlockPromise = this.wsProvider.getBlockNumber();
        const wsBlock = await Promise.race([
          wsBlockPromise,
          new Promise<number>((_, reject) =>
            setTimeout(() => reject(new Error("ws getBlockNumber timeout")), 10000)
          ),
        ]);

        if (wsBlock <= this.lastSeenBlock) {
          // Block hasn't advanced — cross-check via HTTP RPC
          let httpBlock = 0;
          try {
            httpBlock = await this.httpProvider.getBlockNumber();
          } catch {}
          if (httpBlock > wsBlock) {
            console.warn(`⚠️ WS stale: ws=${wsBlock} http=${httpBlock}, forcing reconnect`);
            this.handleReconnect();
            return;
          }
        }
        this.lastSeenBlock = wsBlock;
        const idleMs = Date.now() - this.lastHeartbeat;
        if (idleMs > 5 * 60 * 1000) {
          // No OrdersMatched events for 5 minutes despite blocks advancing — possible
          // dead event subscription. Force a reconnect.
          console.warn(`⚠️ No events for ${Math.round(idleMs / 1000)}s, forcing reconnect`);
          this.handleReconnect();
        }
      } catch (error) {
        console.error("Heartbeat check failed, reconnecting", error);
        this.handleReconnect();
      }
    }, 30000);
  }

  private reconnecting = false;
  private async handleReconnect(): Promise<void> {
    // Only one reconnect at a time
    if (this.reconnecting) return;
    this.reconnecting = true;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error(`❌ Max reconnection attempts (${this.maxReconnectAttempts}) reached, exiting for pm2 restart`);
      process.exit(1);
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
        try { await this.wsProvider.destroy(); } catch {}
        this.wsProvider = new ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
        this.lastHeartbeat = Date.now();
        await this.setupWebSocketHandlers();
        await this.setupEventListeners();
        this.reconnectAttempts = 0;
        this.reconnecting = false;
      } catch (error) {
        console.error("❌ Reconnection failed:", error);
        this.reconnecting = false;
        this.handleReconnect();
      }
    }, delay);
  }

  private async setupEventListeners(): Promise<void> {
    try {
      // V2 contracts (post-migration)
      const v2Exchange = new ethers.Contract(CONFIG.EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, this.wsProvider);
      const v2CtfExchange = new ethers.Contract(CONFIG.CTF_EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, this.wsProvider);

      // V1 contracts still emit during the transition period — listen too.
      const v1Exchange = new ethers.Contract(V1_EXCHANGE_CONTRACT, V1_ORDERS_MATCHED_ABI, this.wsProvider);
      const v1CtfExchange = new ethers.Contract(V1_CTF_EXCHANGE_CONTRACT, V1_ORDERS_MATCHED_ABI, this.wsProvider);

      console.log(`📡 Listening to OrdersMatched events:`);
      console.log(`   V2 Main: ${CONFIG.EXCHANGE_CONTRACT}`);
      console.log(`   V2 CTF:  ${CONFIG.CTF_EXCHANGE_CONTRACT}`);
      console.log(`   V1 Main: ${V1_EXCHANGE_CONTRACT}`);
      console.log(`   V1 CTF:  ${V1_CTF_EXCHANGE_CONTRACT}`);

      // V2 OrdersMatched: (takerOrderHash, takerOrderMaker, side, tokenId, makerAmountFilled, takerAmountFilled)
      const onV2 = (label: ExchangeType) => (
        takerOrderHash: string,
        takerOrderMaker: string,
        side: bigint,
        tokenId: bigint,
        makerAmountFilled: bigint,
        takerAmountFilled: bigint,
        event: ContractEventPayload
      ) => {
        this.lastHeartbeat = Date.now();
        this.handleOrdersMatched(
          label,
          takerOrderHash,
          takerOrderMaker,
          side,
          tokenId,
          makerAmountFilled,
          takerAmountFilled,
          event.log.transactionHash
        );
      };

      // V1 OrdersMatched: (takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled)
      // Translate to V2 shape: USDC asset id is 0 in V1.
      const onV1 = (label: ExchangeType) => (
        takerOrderHash: string,
        takerOrderMaker: string,
        makerAssetId: bigint,
        takerAssetId: bigint,
        makerAmountFilled: bigint,
        takerAmountFilled: bigint,
        event: ContractEventPayload
      ) => {
        this.lastHeartbeat = Date.now();
        const isBuy = makerAssetId.toString() === "0"; // V1: maker offering USDC ⇒ taker buys tokens
        const side = isBuy ? 0n : 1n;
        const tokenId = isBuy ? takerAssetId : makerAssetId;
        this.handleOrdersMatched(
          label,
          takerOrderHash,
          takerOrderMaker,
          side,
          tokenId,
          makerAmountFilled,
          takerAmountFilled,
          event.log.transactionHash
        );
      };

      v2Exchange.on("OrdersMatched", onV2("Main Exchange"));
      v2CtfExchange.on("OrdersMatched", onV2("CTF Exchange"));
      v1Exchange.on("OrdersMatched", onV1("Main Exchange"));
      v1CtfExchange.on("OrdersMatched", onV1("CTF Exchange"));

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
    side: bigint,
    tokenId: bigint,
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
      this.processedTradesOrder.push(tradeId);
      // FIFO eviction to keep memory bounded
      if (this.processedTradesOrder.length > this.maxProcessedTrades) {
        const evict = this.processedTradesOrder.shift();
        if (evict) this.processedTrades.delete(evict);
      }

      // Analyze the trade
      const tradeAnalysis = this.analyzeTrade(side, tokenId, makerAmountFilled, takerAmountFilled);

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

  // V2: side directly tells us BUY (0) vs SELL (1) from the taker's perspective.
  // BUY  → taker pays pUSD (= makerAmountFilled), receives tokens (= takerAmountFilled)
  // SELL → taker pays tokens (= makerAmountFilled), receives pUSD (= takerAmountFilled)
  // Mirrors V1 logic where makerAssetId==0 (USDC) implied taker BUY.
  private analyzeTrade(side: bigint, tokenId: bigint, makerAmountFilled: bigint, takerAmountFilled: bigint): TradeAnalysis {
    const isBuy = Number(side) === 0;
    const usdcAmount = isBuy
      ? parseFloat(ethers.formatUnits(makerAmountFilled, USDC_DECIMALS))
      : parseFloat(ethers.formatUnits(takerAmountFilled, USDC_DECIMALS));
    const tokenAmount = isBuy
      ? parseFloat(ethers.formatUnits(takerAmountFilled, 6))
      : parseFloat(ethers.formatUnits(makerAmountFilled, 6));

    return {
      usdcAmount,
      isLargeTrade: usdcAmount >= CONFIG.MIN_TRADE_AMOUNT_USDC,
      traders: {
        leftMaker: "",
        rightMaker: "",
      },
      tokenAmount,
      assetId: tokenId.toString(),
      isBuy,
    };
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
