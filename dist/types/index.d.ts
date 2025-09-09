export interface Config {
    readonly POLYGON_WS_URL: string;
    readonly POLYGON_RPC_URL: string;
    readonly TELEGRAM_BOT_TOKEN?: string;
    readonly TELEGRAM_CHAT_ID?: string;
    readonly POLYMARKET_API_URL: string;
    readonly EXCHANGE_CONTRACT: string;
    readonly CTF_EXCHANGE_CONTRACT: string;
    readonly MIN_TRADE_AMOUNT_USDC: number;
    readonly MAX_MARKET_PARTICIPATIONS: number;
}
export interface OrdersMatchedEvent {
    readonly leftOrderHash: string;
    readonly rightOrderHash: string;
    readonly leftMaker: string;
    readonly rightMaker: string;
    readonly leftMakerAssetId: bigint;
    readonly rightMakerAssetId: bigint;
    readonly leftMakerAmountFilled: bigint;
    readonly rightMakerAmountFilled: bigint;
    readonly leftMakerFeePaid: bigint;
    readonly rightMakerFeePaid: bigint;
    readonly leftTakerAssetId: bigint;
    readonly rightTakerAssetId: bigint;
    readonly leftTakerAmountFilled: bigint;
    readonly rightTakerAmountFilled: bigint;
    readonly leftTakerFeePaid: bigint;
    readonly rightTakerFeePaid: bigint;
}
export interface PolymarketApiResponse {
    readonly traded: number;
}
export interface TelegramNotificationData {
    readonly traderAddress: string;
    readonly usdcAmount: number;
    readonly marketCount: number;
    readonly exchangeType: string;
    readonly traderRole: string;
}
export interface TradeAnalysis {
    readonly usdcAmount: number;
    readonly isLargeTrade: boolean;
    readonly traders: {
        readonly leftMaker: string;
        readonly rightMaker: string;
    };
}
export type ExchangeType = 'Main Exchange' | 'CTF Exchange';
export type TraderRole = 'Left Maker' | 'Right Maker';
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
export declare const ORDERS_MATCHED_ABI: readonly ["event OrdersMatched(bytes32 indexed leftOrderHash, bytes32 indexed rightOrderHash, address indexed leftMaker, address rightMaker, uint256 leftMakerAssetId, uint256 rightMakerAssetId, uint256 leftMakerAmountFilled, uint256 rightMakerAmountFilled, uint256 leftMakerFeePaid, uint256 rightMakerFeePaid, uint256 leftTakerAssetId, uint256 rightTakerAssetId, uint256 leftTakerAmountFilled, uint256 rightTakerAmountFilled, uint256 leftTakerFeePaid, uint256 rightTakerFeePaid)"];
export declare const USDC_ADDRESS: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174";
export declare const USDC_DECIMALS: 6;
export declare const DEFAULT_CONFIG: Partial<Config>;
//# sourceMappingURL=index.d.ts.map