"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProModule = void 0;
const axios_1 = __importDefault(require("axios"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const types_1 = require("../types");
class ProModule {
    config;
    telegramBot;
    topProfitsData;
    proTelegramChatId;
    constructor(config, telegramBot, proTelegramChatId) {
        this.config = config;
        this.telegramBot = telegramBot;
        this.proTelegramChatId = proTelegramChatId;
        this.topProfitsData = this.loadTopProfitsData();
    }
    async checkAndNotifyPro(traderAddress, tradeAnalysis, exchangeType, traderRole) {
        try {
            console.log(`🔍 [Pro] Checking trader: ${traderAddress} (${traderRole})`);
            // Check if trader is in topProfits list
            const rank = this.getTopProfitRank(traderAddress);
            const isTopProfit = rank !== null;
            let winrate = 0;
            let meetsWinrateCriteria = false;
            // If not in topProfits, check winrate criteria
            if (!isTopProfit) {
                const winrateResult = await this.calculateWinrate(traderAddress);
                winrate = winrateResult.winrate;
                meetsWinrateCriteria = tradeAnalysis.usdcAmount >= 1000 && winrate >= 70;
            }
            // Pro criteria: either in topProfits OR (USDC >= $1000 AND winrate >= 70%)
            if (isTopProfit || meetsWinrateCriteria) {
                console.log(`💎 [Pro] PRO TRADER DETECTED! ${traderAddress}`);
                if (isTopProfit && rank) {
                    console.log(`   ✅ In top profits list (rank ${rank})`);
                }
                else {
                    console.log(`   ✅ Meets winrate criteria: $${tradeAnalysis.usdcAmount} USDC, ${winrate}% winrate`);
                }
                // Get market information
                const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
                if (!marketInfo)
                    return false;
                // Calculate odds: (USDT amount / Token amount) * 100
                const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);
                const notificationData = {
                    traderAddress,
                    usdcAmount: tradeAnalysis.usdcAmount,
                    exchangeType,
                    traderRole,
                    marketName: marketInfo.question,
                    marketUrl: marketInfo.url,
                    odds,
                    tradeSize: tradeAnalysis.tokenAmount,
                    isBuy: tradeAnalysis.isBuy,
                    assetId: tradeAnalysis.assetId,
                    winrate,
                    isTopProfit,
                    ...(rank && { rank }),
                };
                await this.sendTelegramNotification(notificationData);
                return true;
            }
            else {
                console.log(`👤 [Pro] Regular trader: ${traderAddress} (not meeting pro criteria)`);
                return false;
            }
        }
        catch (error) {
            console.error(`❌ [Pro] Error checking trader ${traderAddress}:`, error);
            return false;
        }
    }
    getTopProfitRank(traderAddress) {
        const index = this.topProfitsData.topProfits.findIndex(address => address.toLowerCase() === traderAddress.toLowerCase());
        return index !== -1 ? index + 1 : null; // rank = index + 1
    }
    loadTopProfitsData() {
        try {
            const dataPath = path_1.default.join(__dirname, "../data/topProfits.json");
            const data = fs_1.default.readFileSync(dataPath, "utf8");
            return JSON.parse(data);
        }
        catch (error) {
            console.warn("⚠️ [Pro] Could not load topProfits data, using empty list:", error);
            return {
                topProfits: [],
                lastUpdated: new Date().toISOString(),
                description: "Empty list due to loading error",
            };
        }
    }
    async calculateWinrate(traderAddress) {
        try {
            console.log(`📊 [Pro] Calculating winrate for ${traderAddress}...`);
            let allPositions = [];
            let offset = 0;
            const limit = 500; // API limit
            let hasMore = true;
            // Fetch all closed positions with pagination
            while (hasMore) {
                const response = await axios_1.default.get(`${this.config.POLYMARKET_DATA_API_URL}/closed-positions`, {
                    params: {
                        user: traderAddress,
                        limit,
                        offset,
                        sortBy: "REALIZEDPNL",
                        sortDirection: "DESC",
                    },
                    timeout: 15000,
                });
                const positions = response.data;
                allPositions = allPositions.concat(positions);
                // Check if we have more data
                hasMore = positions.length === limit;
                offset += limit;
                console.log(`📊 [Pro] Fetched ${positions.length} positions (total: ${allPositions.length})`);
            }
            // Calculate winrate
            const totalTrades = allPositions.length;
            const successfulTrades = allPositions.filter(position => position.curPrice === 1).length;
            const winrate = totalTrades > 0 ? (successfulTrades / totalTrades) * 100 : 0;
            console.log(`📊 [Pro] Winrate calculation: ${successfulTrades}/${totalTrades} = ${winrate.toFixed(2)}%`);
            return {
                totalTrades,
                successfulTrades,
                winrate,
            };
        }
        catch (error) {
            if (axios_1.default.isAxiosError(error)) {
                throw new types_1.ApiError(`Failed to fetch closed positions for ${traderAddress}: ${error.message}`, error.response?.status);
            }
            throw new types_1.ApiError(`Unexpected error calculating winrate for ${traderAddress}`);
        }
    }
    async getMarketInfo(assetId) {
        try {
            // Try to get market info from Polymarket API
            const response = await axios_1.default.get(`${this.config.POLYMARKET_GAMMA_API_URL}/markets`, {
                params: {
                    clob_token_ids: assetId,
                },
                timeout: 10000,
            });
            if (response.data && response.data.length > 0) {
                const market = response.data[0];
                const event = market.events[0];
                if (!event)
                    return null;
                return {
                    id: market.id,
                    question: market.question,
                    url: `https://polymarket.com/event/${event.slug}`,
                };
            }
            else
                return null;
        }
        catch (error) {
            console.warn(`⚠️ [Pro] Could not fetch market info for asset ${assetId}:`, error?.message || error);
            return null;
        }
    }
    async sendTelegramNotification(data) {
        if (!this.telegramBot || !this.proTelegramChatId) {
            console.log("📱 [Pro] Telegram not configured, skipping notification");
            return;
        }
        try {
            // Format the message based on buy/sell
            const emoji = data.isBuy ? "🟢" : "🔴";
            const action = data.isBuy ? "Buy" : "Sell";
            let message;
            let prefix = "";
            if (data.isTopProfit && data.rank) {
                // Top profit format: 🏆 5️⃣8️⃣. [Market Name](url)
                prefix = `🏆 ${this.getRankEmoji(data.rank)}. `;
            }
            else if (data.winrate !== undefined) {
                // High winrate format: 🎖️ [Market Name](url)
                prefix = "🎖️ ";
            }
            if (data.isBuy) {
                // Buy format: prefix [Market Name](url) Odds | USDC amount
                message = `${prefix}[${data.marketName}](${data.marketUrl})
${data.odds}% | ${Math.floor(data.usdcAmount)} USDC`;
            }
            else {
                // Sell format: prefix [Market Name](url) Odds | USDC amount
                message = `${prefix}[${data.marketName}](${data.marketUrl})
${data.odds}% | ${Math.floor(data.usdcAmount)} USDC`;
            }
            await this.telegramBot.sendMessage(this.proTelegramChatId, message, {
                parse_mode: "Markdown",
                disable_web_page_preview: true,
            });
            console.log(`📱 [Pro] Telegram ${action} notification sent successfully!`);
        }
        catch (error) {
            console.error("❌ [Pro] Error sending Telegram notification:", error);
        }
    }
    getRankEmoji(rank) {
        const rankStr = rank.toString();
        const emojiMap = {
            '0': '0️⃣', '1': '1️⃣', '2': '2️⃣', '3': '3️⃣', '4': '4️⃣',
            '5': '5️⃣', '6': '6️⃣', '7': '7️⃣', '8': '8️⃣', '9': '9️⃣'
        };
        return rankStr.split('').map(digit => emojiMap[digit]).join('');
    }
}
exports.ProModule = ProModule;
//# sourceMappingURL=ProModule.js.map