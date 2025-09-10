"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const axios_1 = __importDefault(require("axios"));
const dotenv_1 = __importDefault(require("dotenv"));
// Load environment variables
dotenv_1.default.config();
const POLYMARKET_API_URL = process.env.POLYMARKET_API_URL || 'https://gamma-api.polymarket.com';
// Test addresses (you can replace these with real addresses)
const TEST_ADDRESSES = [
    '0x1234567890123456789012345678901234567890', // Replace with a real address
    '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd', // Replace with a real address
];
async function testPolymarketAPI() {
    console.log('🧪 Testing Polymarket API...');
    console.log(`📡 API URL: ${POLYMARKET_API_URL}`);
    for (const address of TEST_ADDRESSES) {
        try {
            console.log(`\n🔍 Testing address: ${address}`);
            const response = await axios_1.default.get(`${POLYMARKET_API_URL}/traded`, {
                params: { user: address },
                timeout: 10000
            });
            const marketCount = response.data.traded || 0;
            console.log(`✅ Markets traded: ${marketCount}`);
            if (marketCount < 10) {
                console.log(`👶 This would be considered a "Freshie"!`);
            }
            else {
                console.log(`👨‍💼 Experienced trader`);
            }
        }
        catch (error) {
            if (axios_1.default.isAxiosError(error)) {
                console.error(`❌ Error testing ${address}:`, error.message);
                if (error.response) {
                    console.error(`   Status: ${error.response.status}`);
                    console.error(`   Data:`, error.response.data);
                }
            }
            else {
                console.error(`❌ Unexpected error testing ${address}:`, error);
            }
        }
    }
}
// Run the test
testPolymarketAPI().catch((error) => {
    console.error('❌ API test failed:', error);
    process.exit(1);
});
//# sourceMappingURL=test-api.js.map