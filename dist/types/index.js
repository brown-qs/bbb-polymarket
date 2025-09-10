"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_CONFIG = exports.USDC_DECIMALS = exports.USDC_ADDRESS = exports.ORDERS_MATCHED_ABI = exports.ApiError = exports.WebSocketConnectionError = exports.PolymarketListenerError = void 0;
// Error types
class PolymarketListenerError extends Error {
    code;
    constructor(message, code) {
        super(message);
        this.code = code;
        this.name = "PolymarketListenerError";
    }
}
exports.PolymarketListenerError = PolymarketListenerError;
class WebSocketConnectionError extends PolymarketListenerError {
    reconnectAttempts;
    constructor(message, reconnectAttempts) {
        super(message, "WEBSOCKET_CONNECTION_ERROR");
        this.reconnectAttempts = reconnectAttempts;
        this.name = "WebSocketConnectionError";
    }
}
exports.WebSocketConnectionError = WebSocketConnectionError;
class ApiError extends PolymarketListenerError {
    statusCode;
    constructor(message, statusCode) {
        super(message, "API_ERROR");
        this.statusCode = statusCode;
        this.name = "ApiError";
    }
}
exports.ApiError = ApiError;
// Contract ABI type - will be imported in the main file
exports.ORDERS_MATCHED_ABI = require("../abi/exchange.json"); // Will be set in main file
// Constants
exports.USDC_ADDRESS = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174";
exports.USDC_DECIMALS = 6;
exports.DEFAULT_CONFIG = {
    POLYGON_WS_URL: "wss://polygon-rpc.com",
    POLYGON_RPC_URL: "https://polygon-rpc.com",
    POLYMARKET_DATA_API_URL: "https://data-api.polymarket.com",
    POLYMARKET_GAMMA_API_URL: "https://gamma-api.polymarket.com",
    EXCHANGE_CONTRACT: "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E",
    CTF_EXCHANGE_CONTRACT: "0xc5d563a36ae78145c45a50134d48a1215220f80a",
    MIN_TRADE_AMOUNT_USDC: 3500,
    MAX_MARKET_PARTICIPATIONS: 10,
};
//# sourceMappingURL=index.js.map