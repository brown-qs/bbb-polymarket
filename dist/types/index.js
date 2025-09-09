// Error types
export class PolymarketListenerError extends Error {
    code;
    constructor(message, code) {
        super(message);
        this.code = code;
        this.name = 'PolymarketListenerError';
    }
}
export class WebSocketConnectionError extends PolymarketListenerError {
    reconnectAttempts;
    constructor(message, reconnectAttempts) {
        super(message, 'WEBSOCKET_CONNECTION_ERROR');
        this.reconnectAttempts = reconnectAttempts;
        this.name = 'WebSocketConnectionError';
    }
}
export class ApiError extends PolymarketListenerError {
    statusCode;
    constructor(message, statusCode) {
        super(message, 'API_ERROR');
        this.statusCode = statusCode;
        this.name = 'ApiError';
    }
}
// Contract ABI type
export const ORDERS_MATCHED_ABI = [
    "event OrdersMatched(bytes32 indexed leftOrderHash, bytes32 indexed rightOrderHash, address indexed leftMaker, address rightMaker, uint256 leftMakerAssetId, uint256 rightMakerAssetId, uint256 leftMakerAmountFilled, uint256 rightMakerAmountFilled, uint256 leftMakerFeePaid, uint256 rightMakerFeePaid, uint256 leftTakerAssetId, uint256 rightTakerAssetId, uint256 leftTakerAmountFilled, uint256 rightTakerAmountFilled, uint256 leftTakerFeePaid, uint256 rightTakerFeePaid)"
];
// Constants
export const USDC_ADDRESS = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174';
export const USDC_DECIMALS = 6;
export const DEFAULT_CONFIG = {
    POLYGON_WS_URL: 'wss://polygon-rpc.com',
    POLYGON_RPC_URL: 'https://polygon-rpc.com',
    POLYMARKET_API_URL: 'https://gamma-api.polymarket.com',
    EXCHANGE_CONTRACT: '0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E',
    CTF_EXCHANGE_CONTRACT: '0xc5d563a36ae78145c45a50134d48a1215220f80a',
    MIN_TRADE_AMOUNT_USDC: 3500,
    MAX_MARKET_PARTICIPATIONS: 10,
};
//# sourceMappingURL=index.js.map