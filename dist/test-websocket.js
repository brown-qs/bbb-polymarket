import { ethers } from 'ethers';
import dotenv from 'dotenv';
import { ORDERS_MATCHED_ABI, DEFAULT_CONFIG } from './types/index.js';
// Load environment variables
dotenv.config();
const POLYGON_WS_URL = process.env.POLYGON_WS_URL || DEFAULT_CONFIG.POLYGON_WS_URL;
async function testWebSocketConnection() {
    console.log('🧪 Testing WebSocket connection...');
    console.log(`🔌 WebSocket URL: ${POLYGON_WS_URL}`);
    try {
        const provider = new ethers.WebSocketProvider(POLYGON_WS_URL);
        // Test connection
        const blockNumber = await provider.getBlockNumber();
        console.log(`✅ Connected! Current block: ${blockNumber}`);
        // Test event listening (just for a few seconds)
        console.log('📡 Testing event listening for 5 seconds...');
        const contract = new ethers.Contract(DEFAULT_CONFIG.EXCHANGE_CONTRACT, ORDERS_MATCHED_ABI, provider);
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