import axios, { AxiosResponse } from "axios";
import TelegramBot from "node-telegram-bot-api";
import {
  Config,
  TradeAnalysis,
  ExchangeType,
  TraderRole,
  TelegramNotificationData,
  MarketInfo,
  PolymarketApiResponse,
  ApiError,
} from "../types";
import { escapeMarkdownV2 } from "../utils/markdownUtils";
import { publishFeedOut } from "../feedOut";

export class FreshiesModule {
  private readonly config: Config;
  private readonly telegramBot: TelegramBot | null;

  constructor(config: Config, telegramBot: TelegramBot | null) {
    this.config = config;
    this.telegramBot = telegramBot;
  }

  async checkAndNotifyFreshie(
    traderAddress: string,
    tradeAnalysis: TradeAnalysis,
    exchangeType: ExchangeType,
    traderRole: TraderRole,
    transactionHash: string
  ): Promise<boolean> {
    try {

      // Check if this is a large trade first (only Freshies module checks this)
      if (!tradeAnalysis.isLargeTrade) {
        return false;
      }

      console.log(`💰 [Freshies] Large trade detected: $${tradeAnalysis.usdcAmount} USDC`);

      const marketCount = await this.getTraderMarketCount(traderAddress);

      if (marketCount < this.config.MAX_MARKET_PARTICIPATIONS) {
        console.log(`👶 [Freshies] FRESHIE DETECTED! ${traderAddress} has only ${marketCount} market participations`);
        // Get market information
        console.log(`🔍 [Freshies] Getting market info for ${tradeAnalysis.assetId}`);
        const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
        if (!marketInfo) return false;

        // Calculate odds: (USDT amount / Token amount) * 100
        const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);

        // Filter out bets with odds above 70%
        if (odds > 70) {
          console.log(`🚫 [Freshies] Odds too high: ${odds}% (max 70%), filtering out trade from ${traderAddress}`);
          return false;
        }

        const notificationData: TelegramNotificationData = {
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
          ...(marketInfo.outcomeText && { outcomeText: marketInfo.outcomeText }),
        };

        await this.sendTelegramNotification(notificationData);
        return true;
      } else {
        console.log(`👨‍💼 [Freshies] Experienced trader: ${traderAddress} (${marketCount} markets)`);
        return false;
      }
    } catch (error) {
      console.error(`❌ [Freshies] Error checking trader ${traderAddress}:`, error);
      return false;
    }
  }

  private async getTraderMarketCount(traderAddress: string): Promise<number> {
    try {
      const response: AxiosResponse<PolymarketApiResponse> = await axios.get(`${this.config.POLYMARKET_DATA_API_URL}/traded`, {
        params: { user: traderAddress },
        timeout: 10000,
      });

      return response.data.traded || 0;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new ApiError(`Failed to fetch market count for ${traderAddress}: ${error.message}`, error.response?.status);
      }
      throw new ApiError(`Unexpected error fetching market count for ${traderAddress}`);
    }
  }

  private async getMarketInfo(assetId: string): Promise<MarketInfo | null> {
    try {
      // Try to get market info from Polymarket API
      const response = await axios.get(`${this.config.POLYMARKET_GAMMA_API_URL}/markets`, {
        params: {
          clob_token_ids: assetId,
        },
        timeout: 10000,
      });

      if (response.data && response.data.length > 0) {
        const market = response.data[0];
        const event = market.events[0];
        const outcomeIndex = JSON.parse(market.clobTokenIds).findIndex((id: string) => id === assetId);
        const outcomeText = JSON.parse(market.outcomes)[outcomeIndex];
        if (!event) return null;
        return {
          id: market.id,
          question: market.question,
          url: `https://polymarket.com/event/${event.slug}`,
          outcomeText
        };
      } else return null;
    } catch (error: any) {
      console.warn(`⚠️ [Freshies] Could not fetch market info for asset ${assetId}:`, error?.message || error);
      return null;
    }
  }

  private async sendTelegramNotification(data: TelegramNotificationData): Promise<void> {
    if (!this.telegramBot || !this.config.TELEGRAM_FRESHIE_CHAT_ID) {
      console.log("📱 [Freshies] Telegram not configured, skipping notification");
      return;
    }

    try {
      // Format the message based on buy/sell
      const emoji = data.isBuy ? "🟢" : "🔴";
      const action = data.isBuy ? "Buy" : "Sell";

      let message: string;

      const usdcAmount = Math.floor(data.usdcAmount);

      // Add outcome text in brackets if available
      const outcomeText = data.outcomeText ? ` \\[${escapeMarkdownV2(data.outcomeText)}\\]` : '';

      if (data.isBuy) {
        // Buy format: 🟢 [Market Name](link) [Outcome] Odds at time of ping | Buy size
        message = `${emoji} [${escapeMarkdownV2(data.marketName)}](${data.marketUrl})${outcomeText}
${escapeMarkdownV2(data.odds.toString())}% \\| ${escapeMarkdownV2(usdcAmount.toString())} USDC`;
      } else {
        // Sell format: 🔴 [Market Name](link) [Outcome] Odds at time of ping | Sell size
        message = `${emoji} [${escapeMarkdownV2(data.marketName)}](${data.marketUrl})${outcomeText}
${escapeMarkdownV2(data.odds.toString())}% \\| ${escapeMarkdownV2(usdcAmount.toString())} USDC`;
      }

      await this.telegramBot.sendMessage(this.config.TELEGRAM_FRESHIE_CHAT_ID, message, {
        parse_mode: "MarkdownV2",
        disable_web_page_preview: true,
      });
      publishFeedOut("pm-freshies", this.config.TELEGRAM_FRESHIE_CHAT_ID, message, data);

      console.log(`📱 [Freshies] Telegram ${action} notification sent successfully!`);
    } catch (error) {
      console.error("❌ [Freshies] Error sending Telegram notification:", error);
    }
  }
}
