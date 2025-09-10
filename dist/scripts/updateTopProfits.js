"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const axios_1 = __importDefault(require("axios"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
async function updateTopProfits() {
    try {
        console.log("🔄 Fetching top 100 profit traders from Polymarket...");
        const response = await axios_1.default.get("https://lb-api.polymarket.com/profit?window=all&limit=100", {
            timeout: 30000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
        });
        const traders = response.data;
        console.log(`✅ Fetched ${traders.length} traders`);
        // Extract just the wallet addresses (sorted by profit amount)
        const topProfits = traders.map(trader => trader.proxyWallet);
        // Create the data structure
        const topProfitsData = {
            topProfits,
            lastUpdated: new Date().toISOString(),
            description: "List of wallet addresses that are considered top profit traders, sorted by rank (index + 1 = rank). This is a temporary local file that should be replaced with a proper database in production."
        };
        // Write to file
        const dataPath = path_1.default.join(__dirname, "../data/topProfits.json");
        fs_1.default.writeFileSync(dataPath, JSON.stringify(topProfitsData, null, 2));
        console.log(`💾 Updated topProfits.json with ${topProfits.length} traders`);
        console.log(`📅 Last updated: ${topProfitsData.lastUpdated}`);
        // Show top 5 for verification
        console.log("\n🏆 Top 5 traders:");
        for (let i = 0; i < Math.min(5, traders.length); i++) {
            const trader = traders[i];
            if (trader) {
                console.log(`   ${i + 1}. ${trader.name || trader.pseudonym || 'Anonymous'} (${trader.proxyWallet}) - $${trader.amount.toLocaleString()}`);
            }
        }
    }
    catch (error) {
        console.error("❌ Error updating top profits:", error);
        if (axios_1.default.isAxiosError(error)) {
            console.error(`   Status: ${error.response?.status}`);
            console.error(`   Message: ${error.message}`);
        }
        process.exit(1);
    }
}
// Run the script
updateTopProfits().catch((error) => {
    console.error("❌ Script failed:", error);
    process.exit(1);
});
//# sourceMappingURL=updateTopProfits.js.map