"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const FreshiesModule_1 = require("./modules/FreshiesModule");
const ProModule_1 = require("./modules/ProModule");
const types_1 = require("./types");
// Load environment variables
dotenv_1.default.config();
// Configuration with type safety
const CONFIG = {
    POLYGON_WS_URL: process.env.POLYGON_WS_URL ?? types_1.DEFAULT_CONFIG.POLYGON_WS_URL,
    POLYGON_RPC_URL: process.env.POLYGON_RPC_URL ?? types_1.DEFAULT_CONFIG.POLYGON_RPC_URL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    POLYMARKET_DATA_API_URL: types_1.DEFAULT_CONFIG.POLYMARKET_DATA_API_URL,
    POLYMARKET_GAMMA_API_URL: types_1.DEFAULT_CONFIG.POLYMARKET_GAMMA_API_URL,
    EXCHANGE_CONTRACT: process.env.EXCHANGE_CONTRACT ?? types_1.DEFAULT_CONFIG.EXCHANGE_CONTRACT,
    CTF_EXCHANGE_CONTRACT: process.env.CTF_EXCHANGE_CONTRACT ?? types_1.DEFAULT_CONFIG.CTF_EXCHANGE_CONTRACT,
    MIN_TRADE_AMOUNT_USDC: parseInt(process.env.MIN_TRADE_AMOUNT_USDC ?? types_1.DEFAULT_CONFIG.MIN_TRADE_AMOUNT_USDC.toString()),
    MAX_MARKET_PARTICIPATIONS: parseInt(process.env.MAX_MARKET_PARTICIPATIONS ?? types_1.DEFAULT_CONFIG.MAX_MARKET_PARTICIPATIONS.toString()),
};
async function testModules() {
    console.log("🧪 Testing Polymarket Alert Modules...");
    // Test addresses
    const testAddresses = [
        "0x1234567890123456789012345678901234567890", // Replace with real addresses for testing
        "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
    ];
    // Initialize modules (without Telegram bot for testing)
    const freshiesModule = new FreshiesModule_1.FreshiesModule(CONFIG, null);
    const proModule = new ProModule_1.ProModule(CONFIG, null, "test-chat-id");
    for (const address of testAddresses) {
        console.log(`\n🔍 Testing address: ${address}`);
        // Mock trade analysis
        const mockTradeAnalysis = {
            usdcAmount: 5000,
            isLargeTrade: true,
            traders: {
                leftMaker: "",
                rightMaker: "",
            },
            tokenAmount: 100,
            assetId: "123456789",
            isBuy: true,
        };
        try {
            // Test Freshies module
            console.log("👶 Testing Freshies module...");
            const isFreshie = await freshiesModule.checkAndNotifyFreshie(address, mockTradeAnalysis, "Main Exchange", "Taker");
            console.log(`   Result: ${isFreshie ? "Freshie detected" : "Not a freshie"}`);
            // Test Pro module
            console.log("💎 Testing Pro module...");
            const isPro = await proModule.checkAndNotifyPro(address, mockTradeAnalysis, "Main Exchange", "Taker");
            console.log(`   Result: ${isPro ? "Pro trader detected" : "Not a pro trader"}`);
        }
        catch (error) {
            console.error(`❌ Error testing ${address}:`, error);
        }
    }
    console.log("\n✅ Module testing completed!");
}
// Run the test
testModules().catch((error) => {
    console.error("❌ Module test failed:", error);
    process.exit(1);
});
//# sourceMappingURL=test-modules.js.map