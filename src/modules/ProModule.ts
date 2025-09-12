import axios, { AxiosResponse } from "axios";
import TelegramBot from "node-telegram-bot-api";
import fs from "fs";
import path from "path";
import {
  Config,
  TradeAnalysis,
  ExchangeType,
  TraderRole,
  ProNotificationData,
  MarketInfo,
  ClosedPosition,
  WinrateResult,
  ApiError,
} from "../types";
import { DatabaseService } from "../services/DatabaseService";

interface TopProfitsData {
  topProfits: string[];
  lastUpdated: string;
  description: string;
}

export class ProModule {
  private readonly config: Config;
  private readonly telegramBot: TelegramBot | null;
  private readonly topProfitsData: TopProfitsData;
  private readonly databaseService: DatabaseService;

  constructor(config: Config, telegramBot: TelegramBot | null) {
    this.config = config;
    this.telegramBot = telegramBot;
    this.topProfitsData = this.loadTopProfitsData();
    this.databaseService = new DatabaseService();
  }

  async checkAndNotifyPro(
    traderAddress: string,
    tradeAnalysis: TradeAnalysis,
    exchangeType: ExchangeType,
    traderRole: TraderRole
  ): Promise<boolean> {
    try {
      console.log(`🔍 [Pro] Checking trader: ${traderAddress} (${traderRole})`);

      // Check if trader is in topProfits list
      const rank = this.getTopProfitRank(traderAddress);
      const isTopProfit = rank !== null;
      
      let winrate: number = 0;
      let meetsWinrateCriteria = false;

      // If not in topProfits, check winrate criteria
      if (!isTopProfit) {
        if (tradeAnalysis.usdcAmount >= 1500) {
          const winrateResult = await this.calculateWinrate(traderAddress);
          winrate = winrateResult.winrate;
          meetsWinrateCriteria = winrate >= 70;
        }
      }

      // Pro criteria: either in topProfits OR (USDC >= $1000 AND winrate >= 70%)
      if (isTopProfit || meetsWinrateCriteria) {
        console.log(`💎 [Pro] PRO TRADER DETECTED! ${traderAddress}`);
        if (isTopProfit && rank) {
          console.log(`   ✅ In top profits list (rank ${rank})`);
        } else {
          console.log(`   ✅ Meets winrate criteria: $${tradeAnalysis.usdcAmount} USDC, ${winrate}% winrate`);
        }

        // Get market information
        const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
        if (!marketInfo) return false;

        // Calculate odds: (USDT amount / Token amount) * 100
        const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);

        // Get trade count for this question
        const tradeCount = await this.databaseService.incrementTradeCount(marketInfo.question);

        // Get total PnL for the trader
        let totalPnl: number | undefined;
        if (!isTopProfit) {
          // For rate pro traders, get their PnL
          totalPnl = await this.getTraderPnl(traderAddress);
        } else {
          // For top profit traders, get their PnL from the top profits data
          totalPnl = await this.getTraderPnl(traderAddress);
        }

        const notificationData: ProNotificationData = {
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
          totalPnl,
          tradeCount,
          ...(rank && { rank }),
        };

        await this.sendTelegramNotification(notificationData);
        return true;
      } else {
        console.log(`👤 [Pro] Regular trader: ${traderAddress} (not meeting pro criteria)`);
        return false;
      }
    } catch (error) {
      console.error(`❌ [Pro] Error checking trader ${traderAddress}:`, error);
      return false;
    }
  }

  private getTopProfitRank(traderAddress: string): number | null {
    const index = this.topProfitsData.topProfits.findIndex(
      address => address.toLowerCase() === traderAddress.toLowerCase()
    );
    return index !== -1 ? index + 1 : null; // rank = index + 1
  }

  private loadTopProfitsData(): TopProfitsData {
    try {
      const dataPath = path.join(__dirname, "../data/topProfits.json");
      const data = fs.readFileSync(dataPath, "utf8");
      return JSON.parse(data);
    } catch (error) {
      console.warn("⚠️ [Pro] Could not load topProfits data, using empty list:", error);
      return {
        topProfits: [],
        lastUpdated: new Date().toISOString(),
        description: "Empty list due to loading error",
      };
    }
  }

  private async calculateWinrate(traderAddress: string): Promise<WinrateResult> {
    try {
      console.log(`📊 [Pro] Calculating winrate for ${traderAddress}...`);
      
      let winCount = 0;
      let lossCount = 0;
      let offset = 0;
      const limit = 500; // API limit
      let hasMore = true;

      // Fetch closed positions with early exit optimization
      while (hasMore) {
        const response: AxiosResponse<ClosedPosition[]> = await axios.get(
          `${this.config.POLYMARKET_DATA_API_URL}/closed-positions`,
          {
            params: {
              user: traderAddress,
              limit,
              offset,
            },
            timeout: 15000,
          }
        );

        const positions = response.data;
        
        // Process positions in this batch
        for (const position of positions) {
          if (position.curPrice === 1) {
            // Win record
            winCount++;
          }
          if (position.curPrice === 0) {
            // Loss record - we're now in the loss section
            lossCount++;
          }
        }
        // Early exit: if losses exceed win/7*3 (70% threshold), we can stop
        // win/7*3 = win * 3/7 = win * 0.428... ≈ win * 0.43
        // If losses > win * 0.43, then winrate < 70%
        if (lossCount > winCount * 0.43) {
          console.log(`📊 [Pro] Early exit: losses (${lossCount}) exceed 70% threshold for wins (${winCount})`);
          break;
        }

        // Check if we have more data and haven't hit early exit
        hasMore = positions.length === limit;
        offset += limit;

        console.log(`📊 [Pro] Fetched ${positions.length} positions (wins: ${winCount}, losses: ${lossCount})`);
      }

      const totalTrades = winCount + lossCount;
      const winrate = totalTrades > 0 ? (winCount / totalTrades) * 100 : 0;

      console.log(`📊 [Pro] Winrate calculation: ${winCount}/${totalTrades} = ${winrate.toFixed(2)}%`);

      return {
        totalTrades,
        successfulTrades: winCount,
        winrate,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new ApiError(`Failed to fetch closed positions for ${traderAddress}: ${error.message}`, error.response?.status);
      }
      throw new ApiError(`Unexpected error calculating winrate for ${traderAddress}`);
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
        if (!event) return null;
        return {
          id: market.id,
          question: market.question,
          url: `https://polymarket.com/event/${event.slug}`,
        };
      } else return null;
    } catch (error: any) {
      console.warn(`⚠️ [Pro] Could not fetch market info for asset ${assetId}:`, error?.message || error);
      return null;
    }
  }

  private async sendTelegramNotification(data: ProNotificationData): Promise<void> {
    if (!this.telegramBot || !this.config.TELEGRAM_PRO_CHAT_ID) {
      console.log("📱 [Pro] Telegram not configured, skipping notification");
      return;
    }

    try {
      // Format the message based on buy/sell
      const emoji = data.isBuy ? "🟢" : "🔴";
      const action = data.isBuy ? "Buy" : "Sell";

      let message: string;
      let prefix = "";

      if (data.isTopProfit && data.rank) {
        // Top profit format: 🏆 5️⃣8️⃣. [Market Name](url)
        prefix = `🏆 ${this.getRankEmoji(data.rank)}. `;
      } else if (data.winrate !== undefined) {
        // High winrate format: 🎖️ [Market Name](url)
        prefix = "🎖️ ";
      }

      // Get counter prefix
      const counterPrefix = data.tradeCount === 1 ? "⭐️" : `[${data.tradeCount}]`;
      
      // Create USDC amount with PolygonScan link (we'll need transaction hash for this)
      const usdcAmountText = `[${Math.floor(data.usdcAmount)} USDC](https://polygonscan.com/tx/0x)`;
      
      // Create PnL and Winrate text with Polymarket profile link
      let pnlWinrateText = "";
      if (data.isTopProfit && data.totalPnl !== undefined) {
        // Top profit trader - only show PnL
        pnlWinrateText = `[$${data.totalPnl.toLocaleString()} PnL](https://polymarket.com/${data.traderAddress})`;
      } else if (data.winrate !== undefined && data.totalPnl !== undefined) {
        // Rate pro trader - show both PnL and winrate
        pnlWinrateText = `[$${data.totalPnl.toLocaleString()} PnL | ${data.winrate.toFixed(1)}% WR](https://polymarket.com/${data.traderAddress})`;
      }

      if (data.isBuy) {
        // Buy format: counter prefix prefix 🟢 [Market Name](url) Odds | USDC | PnL | Winrate
        message = `${counterPrefix} ${prefix}${emoji} [${data.marketName}](${data.marketUrl})
${data.odds}% | ${usdcAmountText} | ${pnlWinrateText}`;
      } else {
        // Sell format: counter prefix prefix 🔴 [Market Name](url) Odds | USDC | PnL | Winrate
        message = `${counterPrefix} ${prefix}${emoji} [${data.marketName}](${data.marketUrl})
${data.odds}% | ${usdcAmountText} | ${pnlWinrateText}`;
      }

      await this.telegramBot.sendMessage(this.config.TELEGRAM_PRO_CHAT_ID, message, {
        parse_mode: "Markdown",
        disable_web_page_preview: true,
      });

      console.log(`📱 [Pro] Telegram ${action} notification sent successfully!`);
    } catch (error) {
      console.error("❌ [Pro] Error sending Telegram notification:", error);
    }
  }

  private async getTraderPnl(traderAddress: string): Promise<number | undefined> {
    try {
      const response = await axios.get(
        "https://lb-api.polymarket.com/profit",
        {
          params: {
            window: "all",
            limit: 1,
            address: traderAddress,
          },
          timeout: 10000,
        }
      );

      if (response.data && response.data.length > 0) {
        return response.data[0].amount;
      }
      return undefined;
    } catch (error) {
      console.warn(`⚠️ [Pro] Could not fetch PnL for ${traderAddress}:`, error);
      return undefined;
    }
  }

  private getRankEmoji(rank: number): string {
    const rankStr = rank.toString();
    const emojiMap: { [key: string]: string } = {
      '0': '0️⃣', '1': '1️⃣', '2': '2️⃣', '3': '3️⃣', '4': '4️⃣',
      '5': '5️⃣', '6': '6️⃣', '7': '7️⃣', '8': '8️⃣', '9': '9️⃣'
    };
    
    return rankStr.split('').map(digit => emojiMap[digit]).join('');
  }
}
