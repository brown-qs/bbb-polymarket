export interface Config {
    readonly POLYGON_WS_URL: string;
    readonly POLYGON_RPC_URL: string;
    readonly TELEGRAM_BOT_TOKEN?: string;
    readonly TELEGRAM_CHAT_ID?: string;
    readonly POLYMARKET_DATA_API_URL: string;
    readonly POLYMARKET_GAMMA_API_URL: string;
    readonly EXCHANGE_CONTRACT: string;
    readonly CTF_EXCHANGE_CONTRACT: string;
    readonly MIN_TRADE_AMOUNT_USDC: number;
    readonly MAX_MARKET_PARTICIPATIONS: number;
}
export interface OrdersMatchedEvent {
    readonly takerOrderHash: string;
    readonly takerOrderMaker: string;
    readonly makerAssetId: bigint;
    readonly takerAssetId: bigint;
    readonly makerAmountFilled: bigint;
    readonly takerAmountFilled: bigint;
}
export interface PolymarketApiResponse {
    readonly traded: number;
}
export interface MarketInfo {
    readonly id: string;
    readonly question: string;
    readonly url: string;
}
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
}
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
}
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
export interface WinrateResult {
    readonly totalTrades: number;
    readonly successfulTrades: number;
    readonly winrate: number;
}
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
export type ExchangeType = "Main Exchange" | "CTF Exchange";
export type TraderRole = "Taker";
export declare class PolymarketListenerError extends Error {
    readonly code?: string | undefined;
    constructor(message: string, code?: string | undefined);
}
export declare class WebSocketConnectionError extends PolymarketListenerError {
    readonly reconnectAttempts: number;
    constructor(message: string, reconnectAttempts: number);
}
export declare class ApiError extends PolymarketListenerError {
    readonly statusCode?: number | undefined;
    constructor(message: string, statusCode?: number | undefined);
}
export declare const ORDERS_MATCHED_ABI: any;
export declare const USDC_ADDRESS: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174";
export declare const USDC_DECIMALS: 6;
export declare const DEFAULT_CONFIG: Partial<Config>;
//# sourceMappingURL=index.d.ts.map