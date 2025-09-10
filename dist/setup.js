"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const readline_1 = __importDefault(require("readline"));
const index_js_1 = require("./types/index.js");
const rl = readline_1.default.createInterface({
    input: process.stdin,
    output: process.stdout
});
function question(prompt) {
    return new Promise((resolve) => {
        rl.question(prompt, resolve);
    });
}
async function setup() {
    console.log('🚀 Polymarket Freshie Listener Setup\n');
    // Check if .env already exists
    if (fs_1.default.existsSync('.env')) {
        const overwrite = await question('⚠️  .env file already exists. Overwrite? (y/N): ');
        if (overwrite.toLowerCase() !== 'y') {
            console.log('✅ Setup cancelled. Using existing .env file.');
            rl.close();
            return;
        }
    }
    console.log('📝 Please provide the following configuration:\n');
    // Telegram Bot Token
    const telegramToken = await question('🤖 Telegram Bot Token (or press Enter to skip): ');
    // Telegram Chat ID
    const telegramChatId = await question('💬 Telegram Chat ID (or press Enter to skip): ');
    // WebSocket RPC URL
    const wsUrl = await question('🔌 Polygon WebSocket RPC URL (or press Enter for default): ') || index_js_1.DEFAULT_CONFIG.POLYGON_WS_URL;
    // HTTP RPC URL (fallback)
    const rpcUrl = await question('🌐 Polygon HTTP RPC URL (or press Enter for default): ') || index_js_1.DEFAULT_CONFIG.POLYGON_RPC_URL;
    // Min trade amount
    const minTradeAmount = await question('💰 Minimum trade amount in USDC (or press Enter for 3500): ') || index_js_1.DEFAULT_CONFIG.MIN_TRADE_AMOUNT_USDC.toString();
    // Max market participations
    const maxMarkets = await question('👶 Max market participations for "Freshie" (or press Enter for 10): ') || index_js_1.DEFAULT_CONFIG.MAX_MARKET_PARTICIPATIONS.toString();
    // Create .env content
    const envContent = `# RPC Configuration
POLYGON_WS_URL=${wsUrl}
POLYGON_RPC_URL=${rpcUrl}

# Telegram Bot Configuration
TELEGRAM_BOT_TOKEN=${telegramToken}
TELEGRAM_CHAT_ID=${telegramChatId}

# Polymarket API
POLYMARKET_DATA_API_URL=${index_js_1.DEFAULT_CONFIG.POLYMARKET_DATA_API_URL}
POLYMARKET_GAMMA_API_URL=${index_js_1.DEFAULT_CONFIG.POLYMARKET_GAMMA_API_URL}

# Contract Addresses
EXCHANGE_CONTRACT=${index_js_1.DEFAULT_CONFIG.EXCHANGE_CONTRACT}
CTF_EXCHANGE_CONTRACT=${index_js_1.DEFAULT_CONFIG.CTF_EXCHANGE_CONTRACT}

# Configuration
MIN_TRADE_AMOUNT_USDC=${minTradeAmount}
MAX_MARKET_PARTICIPATIONS=${maxMarkets}
`;
    // Write .env file
    fs_1.default.writeFileSync('.env', envContent);
    console.log('\n✅ Configuration saved to .env file!');
    console.log('\n📋 Next steps:');
    console.log('1. Review your .env file');
    console.log('2. Test the API: npm run test-api');
    console.log('3. Test WebSocket: npm run test-websocket');
    console.log('4. Start the listener: npm start');
    console.log('\n📖 For more information, see README.md');
    rl.close();
}
setup().catch((error) => {
    console.error('❌ Setup failed:', error);
    process.exit(1);
});
//# sourceMappingURL=setup.js.map