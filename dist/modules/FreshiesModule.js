"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FreshiesModule = void 0;
const axios_1 = __importDefault(require("axios"));
const types_1 = require("../types");
class FreshiesModule {
    config;
    telegramBot;
    constructor(config, telegramBot) {
        this.config = config;
        this.telegramBot = telegramBot;
    }
    async checkAndNotifyFreshie(traderAddress, tradeAnalysis, exchangeType, traderRole) {
        try {
            console.log(`🔍 [Freshies] Checking trader: ${traderAddress} (${traderRole})`);
            // Check if this is a large trade first (only Freshies module checks this)
            if (!tradeAnalysis.isLargeTrade) {
                console.log(`💸 [Freshies] Trade amount: $${tradeAnalysis.usdcAmount} USDC (below threshold)`);
                return false;
            }
            console.log(`💰 [Freshies] Large trade detected: $${tradeAnalysis.usdcAmount} USDC`);
            const marketCount = await this.getTraderMarketCount(traderAddress);
            if (marketCount < this.config.MAX_MARKET_PARTICIPATIONS) {
                console.log(`👶 [Freshies] FRESHIE DETECTED! ${traderAddress} has only ${marketCount} market participations`);
                // Get market information
                const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
                if (!marketInfo)
                    return false;
                // Calculate odds: (USDT amount / Token amount) * 100
                const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);
                const notificationData = {
                    traderAddress,
                    usdcAmount: tradeAnalysis.usdcAmount,
                    marketCount,
                    exchangeType,
                    traderRole,
                    marketName: marketInfo.question,
                    marketUrl: marketInfo.url,
                    odds,
                    tradeSize: tradeAnalysis.tokenAmount,
                    isBuy: tradeAnalysis.isBuy,
                    assetId: tradeAnalysis.assetId,
                };
                await this.sendTelegramNotification(notificationData);
                return true;
            }
            else {
                console.log(`👨‍💼 [Freshies] Experienced trader: ${traderAddress} (${marketCount} markets)`);
                return false;
            }
        }
        catch (error) {
            console.error(`❌ [Freshies] Error checking trader ${traderAddress}:`, error);
            return false;
        }
    }
    async getTraderMarketCount(traderAddress) {
        try {
            const response = await axios_1.default.get(`${this.config.POLYMARKET_DATA_API_URL}/traded`, {
                params: { user: traderAddress },
                timeout: 10000,
            });
            return response.data.traded || 0;
        }
        catch (error) {
            if (axios_1.default.isAxiosError(error)) {
                throw new types_1.ApiError(`Failed to fetch market count for ${traderAddress}: ${error.message}`, error.response?.status);
            }
            throw new types_1.ApiError(`Unexpected error fetching market count for ${traderAddress}`);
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
            console.warn(`⚠️ [Freshies] Could not fetch market info for asset ${assetId}:`, error?.message || error);
            return null;
        }
    }
    async sendTelegramNotification(data) {
        if (!this.telegramBot || !this.config.TELEGRAM_CHAT_ID) {
            console.log("📱 [Freshies] Telegram not configured, skipping notification");
            return;
        }
        try {
            // Format the message based on buy/sell
            const emoji = data.isBuy ? "🟢" : "🔴";
            const action = data.isBuy ? "Buy" : "Sell";
            let message;
            if (data.isBuy) {
                // Buy format: 🟢 Market Name(hyperlink to pm) Odds at time of ping | Buy size
                message = `${emoji} [${data.marketName}](${data.marketUrl})
${data.odds}% | ${Math.floor(data.usdcAmount)} USDC`;
            }
            else {
                // Sell format: 🔴 Market Name Odds at time of ping | Sell size
                message = `${emoji} [${data.marketName}](${data.marketUrl})
${data.odds}% | ${Math.floor(data.usdcAmount)} USDC`;
            }
            await this.telegramBot.sendMessage(this.config.TELEGRAM_CHAT_ID, message, {
                parse_mode: "Markdown",
                disable_web_page_preview: true,
            });
            console.log(`📱 [Freshies] Telegram ${action} notification sent successfully!`);
        }
        catch (error) {
            console.error("❌ [Freshies] Error sending Telegram notification:", error);
        }
    }
}
exports.FreshiesModule = FreshiesModule;
//# sourceMappingURL=FreshiesModule.js.map