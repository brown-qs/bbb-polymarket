// Import types from ethers if available, otherwise use any
type BigInt = any;

// Configuration interface
export interface Config {
  readonly POLYGON_WS_URL: string;
  readonly POLYGON_RPC_URL: string;
  readonly TELEGRAM_BOT_TOKEN?: string;
  readonly TELEGRAM_FRESHIE_CHAT_ID?: string;
  readonly TELEGRAM_PRO_CHAT_ID?: string;
  readonly POLYMARKET_DATA_API_URL: string;
  readonly POLYMARKET_GAMMA_API_URL: string;
  readonly EXCHANGE_CONTRACT: string;
  readonly CTF_EXCHANGE_CONTRACT: string;
  readonly MIN_TRADE_AMOUNT_USDC: number;
  readonly MAX_MARKET_PARTICIPATIONS: number;
}

// OrdersMatched event interface (from actual ABI)
export interface OrdersMatchedEvent {
  readonly takerOrderHash: string;
  readonly takerOrderMaker: string;
  readonly makerAssetId: bigint;
  readonly takerAssetId: bigint;
  readonly makerAmountFilled: bigint;
  readonly takerAmountFilled: bigint;
}

// Polymarket API response interface
export interface PolymarketApiResponse {
  readonly traded: number;
}

// Market information interface
export interface MarketInfo {
  readonly id: string;
  readonly question: string;
  readonly url: string;
  readonly outcomeText?: string;
}

// Telegram notification data
export interface TelegramNotificationData {
  readonly traderAddress: string;
  readonly usdcAmount: number;
  readonly marketCount: number;
  readonly exchangeType: string;
  readonly traderRole: string;
  readonly marketName: string;
  readonly marketUrl: string;
  readonly odds: number;
  readonly tradeSize: number;
  readonly isBuy: boolean;
  readonly assetId: string;
  readonly outcomeText?: string;
}

// Pro module notification data
export interface ProNotificationData {
  readonly traderAddress: string;
  readonly usdcAmount: number;
  readonly exchangeType: string;
  readonly traderRole: string;
  readonly marketName: string;
  readonly marketUrl: string;
  readonly odds: number;
  readonly tradeSize: number;
  readonly isBuy: boolean;
  readonly assetId: string;
  readonly winrate?: number;
  readonly isTopProfit: boolean;
  readonly rank?: number | undefined;
  readonly totalPnl?: number | undefined;
  readonly tradeCount: number;
  readonly transactionHash: string;
  readonly outcomeText?: string;
}

// Closed position data from Polymarket API
export interface ClosedPosition {
  readonly proxyWallet: string;
  readonly asset: string;
  readonly conditionId: string;
  readonly avgPrice: number;
  readonly totalBought: number;
  readonly realizedPnl: number;
  readonly curPrice: number;
  readonly title: string;
  readonly slug: string;
  readonly icon: string;
  readonly eventSlug: string;
  readonly outcome: string;
  readonly outcomeIndex: number;
  readonly oppositeOutcome: string;
  readonly oppositeAsset: string;
  readonly endDate: string;
}

// Winrate calculation result
export interface WinrateResult {
  readonly totalTrades: number;
  readonly successfulTrades: number;
  readonly winrate: number;
}

// Trade analysis result
export interface TradeAnalysis {
  readonly usdcAmount: number;
  readonly isLargeTrade: boolean;
  readonly traders: {
    readonly leftMaker: string;
    readonly rightMaker: string;
  };
  readonly tokenAmount: number;
  readonly assetId: string;
  readonly isBuy: boolean;
}

// Exchange types
export type ExchangeType = "Main Exchange" | "CTF Exchange";
export type TraderRole = "Taker";

// Error types
export class PolymarketListenerError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message);
    this.name = "PolymarketListenerError";
  }
}

export class WebSocketConnectionError extends PolymarketListenerError {
  constructor(message: string, public readonly reconnectAttempts: number) {
    super(message, "WEBSOCKET_CONNECTION_ERROR");
    this.name = "WebSocketConnectionError";
  }
}

export class ApiError extends PolymarketListenerError {
  constructor(message: string, public readonly statusCode?: number) {
    super(message, "API_ERROR");
    this.name = "ApiError";
  }
}

// Contract ABI type - will be imported in the main file
export const ORDERS_MATCHED_ABI = require("../abi/exchange.json"); // Will be set in main file

// Constants
export const USDC_ADDRESS = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174" as const;
export const USDC_DECIMALS = 6 as const;
export const DEFAULT_CONFIG: Partial<Config> = {
  POLYGON_WS_URL: "wss://polygon-rpc.com",
  POLYGON_RPC_URL: "https://polygon-rpc.com",
  POLYMARKET_DATA_API_URL: "https://data-api.polymarket.com",
  POLYMARKET_GAMMA_API_URL: "https://gamma-api.polymarket.com",
  // V2 contracts (post-2026-04-28 migration). V1 (0x4bFb41d5..., 0xc5d563a3...) no longer emits trades.
  EXCHANGE_CONTRACT: "0xE111180000d2663C0091e4f400237545B87B996B",
  CTF_EXCHANGE_CONTRACT: "0xe2222d279d744050d28e00520010520000310F59",
  MIN_TRADE_AMOUNT_USDC: 3500,
  MAX_MARKET_PARTICIPATIONS: 10,
} as const;
