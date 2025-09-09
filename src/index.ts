import { ethers } from "ethers";
import axios, { AxiosResponse } from "axios";
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import {
  Config,
  OrdersMatchedEvent,
  PolymarketApiResponse,
  TelegramNotificationData,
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
  MarketInfo,
} from "./types";

// Load environment variables
dotenv.config();

// Configuration with type safety
const CONFIG: Config = {
  POLYGON_WS_URL: process.env.POLYGON_WS_URL ?? DEFAULT_CONFIG.POLYGON_WS_URL!,
  POLYGON_RPC_URL: process.env.POLYGON_RPC_URL ?? DEFAULT_CONFIG.POLYGON_RPC_URL!,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN!,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID!,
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
  private processedTrades: Set<string>;
  private reconnectAttempts: number;
  private readonly maxReconnectAttempts: number = 10;

  constructor() {
    // Use WebSocket provider for real-time event listening
    this.wsProvider = new ethers.WebSocketProvider(CONFIG.POLYGON_WS_URL);
    // Keep HTTP provider for API calls
    this.httpProvider = new ethers.JsonRpcProvider(CONFIG.POLYGON_RPC_URL);
    this.telegramBot = CONFIG.TELEGRAM_BOT_TOKEN ? new TelegramBot(CONFIG.TELEGRAM_BOT_TOKEN) : null;
    this.processedTrades = new Set<string>(); // To avoid duplicate processing
    this.reconnectAttempts = 0;
  }

  async start(): Promise<void> {
    console.log("🚀 Starting Polymarket Freshie Listener...");
    console.log(`📊 Monitoring trades >= $${CONFIG.MIN_TRADE_AMOUNT_USDC} USDC`);
    console.log(`👶 Looking for traders with < ${CONFIG.MAX_MARKET_PARTICIPATIONS} market participations`);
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
    });

    // Fires on provider-level errors
    this.wsProvider.on("error", (err) => {
      console.error("⚠️ Provider error:", err);
      this.handleReconnect();
    });
  }

  private async handleReconnect(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new WebSocketConnectionError("Max reconnection attempts reached", this.reconnectAttempts);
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
          takerAmountFilled: bigint
        ) => {
          this.handleOrdersMatched(
            "Main Exchange",
            takerOrderHash,
            takerOrderMaker,
            makerAssetId,
            takerAssetId,
            makerAmountFilled,
            takerAmountFilled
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
          takerAmountFilled: bigint
        ) => {
          this.handleOrdersMatched("CTF Exchange", takerOrderHash, takerOrderMaker, makerAssetId, takerAssetId, makerAmountFilled, takerAmountFilled);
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
    takerAmountFilled: bigint
  ): Promise<void> {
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

      if (tradeAnalysis.isLargeTrade) {
        console.log(`💰 Large trade detected: $${tradeAnalysis.usdcAmount} USDC`);

        // Check the taker for "Freshie" status
        await this.checkAndNotifyFreshie(takerOrderMaker, tradeAnalysis, exchangeType, "Taker");
      } else {
        console.log(`💸 Trade amount: $${tradeAnalysis.usdcAmount} USDC (below threshold)`);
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

  private async checkAndNotifyFreshie(
    traderAddress: string,
    tradeAnalysis: TradeAnalysis,
    exchangeType: ExchangeType,
    traderRole: TraderRole
  ): Promise<void> {
    try {
      console.log(`🔍 Checking trader: ${traderAddress} (${traderRole})`);

      const marketCount = await this.getTraderMarketCount(traderAddress);

      if (marketCount < CONFIG.MAX_MARKET_PARTICIPATIONS) {
        console.log(`👶 FRESHIE DETECTED! ${traderAddress} has only ${marketCount} market participations`);

        // Get market information
        const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
        if (!marketInfo) return;

        // Calculate odds: (USDT amount / Token amount) * 100
        const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);

        const notificationData: TelegramNotificationData = {
          traderAddress,
          usdcAmount: tradeAnalysis.usdcAmount,
          marketCount,
          exchangeType,
          traderRole,
          marketName: marketInfo.question,
          marketUrl: marketInfo.url,
          odds,
          tradeSize: tradeAnalysis.tokenAmount,
          isBuy: tradeAnalysis.isBuy,
          assetId: tradeAnalysis.assetId,
        };

        await this.sendTelegramNotification(notificationData);
      } else {
        console.log(`👨‍💼 Experienced trader: ${traderAddress} (${marketCount} markets)`);
      }
    } catch (error) {
      console.error(`❌ Error checking trader ${traderAddress}:`, error);
    }
  }

  private async getTraderMarketCount(traderAddress: string): Promise<number> {
    try {
      const response: AxiosResponse<PolymarketApiResponse> = await axios.get(`${CONFIG.POLYMARKET_DATA_API_URL}/traded`, {
        params: { user: traderAddress },
        timeout: 10000,
      });

      return response.data.traded || 0;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new ApiError(`Failed to fetch market count for ${traderAddress}: ${error.message}`, error.response?.status);
      }
      throw new ApiError(`Unexpected error fetching market count for ${traderAddress}`);
    }
  }

  private async getMarketInfo(assetId: string): Promise<MarketInfo | null> {
    try {
      // Try to get market info from Polymarket API
      const marketResponse = await axios.get(`https://clob.polymarket.com/book`, {
        params: {
          token_id: assetId,
        },
        timeout: 10000,
      });

      const conditionId = marketResponse.data.market;

      const response = await axios.get(`${CONFIG.POLYMARKET_DATA_API_URL}/trades`, {
        params: {
          limit: 1,
          market: [conditionId],
        },
        timeout: 10000,
      });

      if (response.data && response.data.length > 0) {
        const trade = response.data[0];
        return {
          id: trade.conditionId,
          question: trade.title,
          url: `https://polymarket.com/event/${trade.eventSlug}/${trade.slug}`,
        };
      } else return null;
    } catch (error: any) {
      console.warn(`⚠️ Could not fetch market info for asset ${assetId}:`, error?.message || error);
      return null;
    }
  }

  private async sendTelegramNotification(data: TelegramNotificationData): Promise<void> {
    if (!this.telegramBot || !CONFIG.TELEGRAM_CHAT_ID) {
      console.log("📱 Telegram not configured, skipping notification");
      return;
    }

    try {
      // Format the message based on buy/sell
      const emoji = data.isBuy ? "🟢" : "🔴";
      const action = data.isBuy ? "Buy" : "Sell";

      let message: string;

      if (data.isBuy) {
        // Buy format: 🟢 Market Name(hyperlink to pm) Odds at time of ping | Buy size
        message = `${emoji} [${data.marketName}](${data.marketUrl})
${data.odds}% | $${data.usdcAmount.toFixed(2)} USDC`;
      } else {
        // Sell format: 🔴 Market Name Odds at time of ping | Sell size
        message = `${emoji} ${data.marketName}
${data.odds}% | $${data.usdcAmount.toFixed(2)} USDC`;
      }

      await this.telegramBot.sendMessage(CONFIG.TELEGRAM_CHAT_ID, message, {
        parse_mode: "Markdown",
        disable_web_page_preview: true,
      });

      console.log(`📱 Telegram ${action} notification sent successfully!`);
    } catch (error) {
      console.error("❌ Error sending Telegram notification:", error);
    }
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
  console.log("\n👋 Shutting down Polymarket Freshie Listener...");
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\n👋 Shutting down Polymarket Freshie Listener...");
  process.exit(0);
});
