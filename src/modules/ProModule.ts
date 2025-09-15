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
import { DatabaseService, TradeData, TopProfitTraderData, AlertType } from "../services/DatabaseService";
import { escapeMarkdownV2 } from "../utils/markdownUtils";

export class ProModule {
  private readonly config: Config;
  private readonly telegramBot: TelegramBot | null;
  private readonly databaseService: DatabaseService;

  constructor(config: Config, telegramBot: TelegramBot | null) {
    this.config = config;
    this.telegramBot = telegramBot;
    this.databaseService = new DatabaseService();
  }

  async checkAndNotifyPro(
    traderAddress: string,
    tradeAnalysis: TradeAnalysis,
    exchangeType: ExchangeType,
    traderRole: TraderRole,
    transactionHash: string
  ): Promise<boolean> {
    try {
      // console.log(`🔍 [Pro] Checking trader: ${traderAddress} (${traderRole})`);

      // Check if trader is in topProfits list
      const topProfitTrader = await this.databaseService.getTopProfitTrader(traderAddress);
      const isTopProfit = topProfitTrader !== null;
      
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
        if (isTopProfit && topProfitTrader) {
          console.log(`   ✅ In top profits list (rank ${topProfitTrader.rank})`);
        } else {
          console.log(`   ✅ Meets winrate criteria: $${tradeAnalysis.usdcAmount} USDC, ${winrate}% winrate`);
        }

        // Get market information
        const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
        if (!marketInfo) return false;

        // Calculate odds: (USDT amount / Token amount) * 100
        const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);

        // Get trade count for this market
        const tradeCount = await this.databaseService.getTradeCountByMarket(marketInfo.question) + 1;

        // Get total PnL for the trader
        let totalPnl: number | undefined;
        if (isTopProfit && topProfitTrader) {
          // For top profit traders, use their PnL from database
          totalPnl = topProfitTrader.totalPnl;
        } else {
          // For rate pro traders, get their PnL from API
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
          transactionHash,
          ...(topProfitTrader && { rank: topProfitTrader.rank }),
        };

        // Store trade in database
        const tradeData: TradeData = {
          transactionHash,
          traderAddress,
          usdcAmount: tradeAnalysis.usdcAmount,
          tokenAmount: tradeAnalysis.tokenAmount,
          odds,
          isBuy: tradeAnalysis.isBuy,
          exchangeType,
          traderRole,
          assetId: tradeAnalysis.assetId,
          marketQuestion: marketInfo.question,
          marketUrl: marketInfo.url,
          alertType: isTopProfit ? AlertType.TOP_PROFIT : AlertType.HIGH_WINRATE,
        };

        await this.databaseService.createTrade(tradeData);

        // Update trader stats with winrate and PnL
        if (winrate > 0) {
          await this.databaseService.updateTraderWinrate(traderAddress, winrate);
        }
        if (totalPnl !== undefined) {
          await this.databaseService.updateTraderPnl(traderAddress, totalPnl);
        }

        await this.sendTelegramNotification(notificationData);
        return true;
      } else {
        // console.log(`👤 [Pro] Regular trader: ${traderAddress} (not meeting pro criteria)`);
        return false;
      }
    } catch (error) {
      console.error(`❌ [Pro] Error checking trader ${traderAddress}:`, error);
      return false;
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
          `${this.config.POLYMARKET_DATA_API_URL}/positions`,
          {
            params: {
              user: traderAddress,
              limit,
              offset,
              sortBy: "PRICE",
              sortDirection: "DESC",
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
        prefix = `🏆 ${this.getRankEmoji(data.rank)} `;
      } else if (data.winrate !== undefined) {
        // High winrate format: 🎖️ [Market Name](url)
        prefix = "🎖️ ";
      }

      // Get counter prefix
      const counterPrefix = data.tradeCount === 1 ? "⭐️" : `${escapeMarkdownV2("["+data.tradeCount.toString()+"]")}`;
      
      // Create USDC amount with PolygonScan link
      const usdcAmount = Math.floor(data.usdcAmount);
      const usdcAmountText = `[${escapeMarkdownV2(`${usdcAmount} USDC`)}](https://polygonscan.com/tx/${data.transactionHash})`;
      
      // Create PnL and Winrate text with Polymarket profile link
      let pnlWinrateText = "";
      if (data.isTopProfit && data.totalPnl !== undefined) {
        // Top profit trader - only show PnL
        const pnl = this.humanizePnl(data.totalPnl);
        pnlWinrateText = `[${escapeMarkdownV2(`${pnl} PnL`)}](https://polymarket.com/${data.traderAddress})`;
      } else if (data.winrate !== undefined && data.totalPnl !== undefined) {
        // Rate pro trader - show both PnL and winrate
        const pnl = this.humanizePnl(data.totalPnl);
        const winrate = data.winrate.toFixed(1);
        pnlWinrateText = `[${escapeMarkdownV2(`${pnl} PnL | ${winrate}% WR`)}](https://polymarket.com/${data.traderAddress})`;
      }

      if (data.isBuy) {
        // Buy format: counter prefix prefix 🟢 [Market Name](url) Odds | USDC | PnL | Winrate
        message = `${counterPrefix} ${prefix}${emoji} [${escapeMarkdownV2(data.marketName)}](${data.marketUrl})
${escapeMarkdownV2(data.odds.toString())}% \\| ${usdcAmountText} \\| ${pnlWinrateText}`;
      } else {
        // Sell format: counter prefix prefix 🔴 [Market Name](url) Odds | USDC | PnL | Winrate
        message = `${counterPrefix} ${prefix}${emoji} [${escapeMarkdownV2(data.marketName)}](${data.marketUrl})
${escapeMarkdownV2(data.odds.toString())}% \\| ${usdcAmountText} \\| ${pnlWinrateText}`;
      }

      await this.telegramBot.sendMessage(this.config.TELEGRAM_PRO_CHAT_ID, message, {
        parse_mode: "MarkdownV2",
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

  private humanizePnl(pnl: number): string {
    const isNegative = pnl < 0;
    const absPnl = Math.abs(pnl);
    
    if (absPnl >= 1000000000) {
      // Billions
      const value = Math.round(absPnl / 1000000000);
      return `${isNegative ? '-' : ''}$${value}b`;
    } else if (absPnl >= 1000000) {
      // Millions
      const value = Math.round(absPnl / 1000000);
      return `${isNegative ? '-' : ''}$${value}m`;
    } else if (absPnl >= 1000) {
      // Thousands
      const value = Math.round(absPnl / 1000);
      return `${isNegative ? '-' : ''}$${value}k`;
    } else {
      // Less than 1000
      const value = Math.round(absPnl);
      return `${isNegative ? '-' : ''}$${value}`;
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
