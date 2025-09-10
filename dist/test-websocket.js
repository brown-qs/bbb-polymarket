"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const ethers_1 = require("ethers");
const dotenv_1 = __importDefault(require("dotenv"));
const index_js_1 = require("./types/index.js");
// Load environment variables
dotenv_1.default.config();
const POLYGON_WS_URL = process.env.POLYGON_WS_URL || index_js_1.DEFAULT_CONFIG.POLYGON_WS_URL;
async function testWebSocketConnection() {
    console.log('🧪 Testing WebSocket connection...');
    console.log(`🔌 WebSocket URL: ${POLYGON_WS_URL}`);
    try {
        const provider = new ethers_1.ethers.WebSocketProvider(POLYGON_WS_URL);
        // Test connection
        const blockNumber = await provider.getBlockNumber();
        console.log(`✅ Connected! Current block: ${blockNumber}`);
        // Test event listening (just for a few seconds)
        console.log('📡 Testing event listening for 5 seconds...');
        const contract = new ethers_1.ethers.Contract(index_js_1.DEFAULT_CONFIG.EXCHANGE_CONTRACT, index_js_1.ORDERS_MATCHED_ABI, provider);
        let eventCount = 0;
        contract.on('OrdersMatched', () => {
            eventCount++;
            console.log(`🔔 Event received! (${eventCount})`);
        });
        // Wait 5 seconds
        await new Promise(resolve => setTimeout(resolve, 5000));
        contract.removeAllListeners();
        await provider.destroy();
        console.log(`✅ Test completed. Events received: ${eventCount}`);
    }
    catch (error) {
        console.error('❌ WebSocket test failed:', error);
    }
}
testWebSocketConnection().catch((error) => {
    console.error('❌ WebSocket test failed:', error);
    process.exit(1);
});
//# sourceMappingURL=test-websocket.js.map