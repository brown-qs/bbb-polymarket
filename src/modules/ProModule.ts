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
import { publishFeedOut } from "../feedOut";

export class ProModule {
  private readonly config: Config;
  private readonly telegramBot: TelegramBot | null;
  private readonly databaseService: DatabaseService;
  // Cache winrate results per trader to avoid hammering Polymarket /positions on every qualifying trade
  private readonly winrateCache: Map<string, { result: WinrateResult; expiresAt: number }> = new Map();
  private readonly winrateCacheTtlMs: number = 60 * 60 * 1000; // 1 hour
  private readonly winrateCacheMax: number = 5000;
  // In-flight dedupe so concurrent trades by the same trader share one calculation
  private readonly winrateInflight: Map<string, Promise<WinrateResult>> = new Map();

  constructor(config: Config, telegramBot: TelegramBot | null) {
    this.config = config;
    this.telegramBot = telegramBot;
    this.databaseService = new DatabaseService();
  }

  private getCachedWinrate(traderAddress: string): WinrateResult | null {
    const entry = this.winrateCache.get(traderAddress);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.winrateCache.delete(traderAddress);
      return null;
    }
    return entry.result;
  }

  private setCachedWinrate(traderAddress: string, result: WinrateResult): void {
    if (this.winrateCache.size >= this.winrateCacheMax) {
      const firstKey = this.winrateCache.keys().next().value;
      if (firstKey) this.winrateCache.delete(firstKey);
    }
    this.winrateCache.set(traderAddress, { result, expiresAt: Date.now() + this.winrateCacheTtlMs });
  }

  private async getOrCalculateWinrate(traderAddress: string): Promise<WinrateResult> {
    const cached = this.getCachedWinrate(traderAddress);
    if (cached) return cached;
    const inflight = this.winrateInflight.get(traderAddress);
    if (inflight) return inflight;
    const promise = (async () => {
      try {
        const result = await this.calculateWinrate(traderAddress);
        this.setCachedWinrate(traderAddress, result);
        return result;
      } finally {
        this.winrateInflight.delete(traderAddress);
      }
    })();
    this.winrateInflight.set(traderAddress, promise);
    return promise;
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

      // Filter out bets below $900 for PM Pulse (silent — these are 99%+ of events)
      if (tradeAnalysis.usdcAmount < 900) {
        return false;
      }

      // Check if trader is in topProfits list
      const topProfitTrader = await this.databaseService.getTopProfitTrader(traderAddress);
      const isTopProfit = topProfitTrader !== null;
      
      let winrate: number = 0;
      let meetsWinrateCriteria = false;

      // If not in topProfits, check winrate criteria
      if (!isTopProfit) {
        if (tradeAnalysis.usdcAmount >= 1500) {
          const winrateResult = await this.getOrCalculateWinrate(traderAddress);
          winrate = winrateResult.winrate;
          meetsWinrateCriteria = winrate >= 70;
        }
      }

      // Pro criteria: either in topProfits OR (USDC >= $1000 AND winrate >= 70%)
      // For top 100 traders, only alert for $50+ bets and limit to one alert per market
        // Get market information (if not already retrieved for top 100 traders)
      if (isTopProfit) {
        if (tradeAnalysis.usdcAmount < 50) {
          console.log(`👤 [Pro] Top profit trader ${traderAddress} bet too small: $${tradeAnalysis.usdcAmount} (min $50)`);
          return false;
        }

        // Check if this top 100 trader has already been alerted for this market
        const alreadyAlerted = await this.databaseService.hasTop100TraderBeenAlertedForMarket(
          traderAddress, 
          tradeAnalysis.assetId
        );
        
        if (alreadyAlerted) {
          console.log(`👤 [Pro] Top profit trader ${traderAddress} already alerted for asset: ${tradeAnalysis.assetId}`);
          return false;
        }
      }

      if (isTopProfit || meetsWinrateCriteria) {
        console.log(`💎 [Pro] PRO TRADER DETECTED! ${traderAddress}`);
        if (isTopProfit && topProfitTrader) {
          console.log(`   ✅ In top profits list (rank ${topProfitTrader.rank})`);
        } else {
          console.log(`   ✅ Meets winrate criteria: $${tradeAnalysis.usdcAmount} USDC, ${winrate}% winrate`);
        }
          // Get market information for high winrate traders
        const marketInfo = await this.getMarketInfo(tradeAnalysis.assetId);
        if (!marketInfo) return false;
        // For top 100 traders, marketInfo is already retrieved above

        // Calculate odds: (USDT amount / Token amount) * 100
        const odds = Math.round((tradeAnalysis.usdcAmount / tradeAnalysis.tokenAmount) * 100);

        // Filter out bets with odds above 70%
        if (odds > 70) {
          console.log(`🚫 [Pro] Odds too high: ${odds}% (max 70%), filtering out trade from ${traderAddress}`);
          return false;
        }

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
          ...(marketInfo.outcomeText && { outcomeText: marketInfo.outcomeText }),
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
      
      let totalWins = 0;
      let totalLosses = 0;
      const MAX_OFFSET = 10000;

      // Phase 1: Count wins from /positions (limit 500, sortBy Price DESC)
      console.log(`📊 [Pro] Phase 1: Counting wins from /positions...`);
      const positionsResult = await this.countWinsFromEndpoint(
        traderAddress, 
        'positions', 
        500, 
        'PRICE', 
        'DESC',
        MAX_OFFSET
      );
      totalWins += positionsResult.wins;
      const positionsOffset = positionsResult.offset;

      // Phase 2: Count wins from /closed-positions (limit 25, sortBy Price DESC)
      console.log(`📊 [Pro] Phase 2: Counting wins from /closed-positions...`);
      const closedPositionsResult = await this.countWinsFromEndpoint(
        traderAddress, 
        'closed-positions', 
        25, 
        'PRICE', 
        'DESC',
        MAX_OFFSET
      );
      totalWins += closedPositionsResult.wins;
      const closedPositionsOffset = closedPositionsResult.offset;

      console.log(`📊 [Pro] Total wins counted: ${totalWins}`);

      // Phase 3: Count losses from /positions (continue from saved offset)
      console.log(`📊 [Pro] Phase 3: Counting losses from /positions...`);
      const positionsLosses = await this.countLossesFromEndpoint(
        traderAddress,
        'positions',
        500,
        'PRICE',
        'DESC',
        positionsOffset,
        totalWins,
        MAX_OFFSET
      );
      totalLosses += positionsLosses.losses;

      // Phase 4: If still valid for 70%, continue with /closed-positions
      if (this.isStillValidFor70Percent(totalWins, totalLosses)) {
        console.log(`📊 [Pro] Phase 4: Counting losses from /closed-positions...`);
        const closedPositionsLosses = await this.countLossesFromEndpoint(
          traderAddress,
          'closed-positions',
          25,
          'PRICE',
          'DESC',
          closedPositionsOffset,
          totalWins,
          MAX_OFFSET
        );
        totalLosses += closedPositionsLosses.losses;
      }

      const totalTrades = totalWins + totalLosses;
      const winrate = totalTrades > 0 ? (totalWins / totalTrades) * 100 : 0;

      console.log(`📊 [Pro] Winrate calculation: ${totalWins}/${totalTrades} = ${winrate.toFixed(2)}%`);

      return {
        totalTrades,
        successfulTrades: totalWins,
        winrate,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new ApiError(`Failed to fetch positions for ${traderAddress}: ${error.message}`, error.response?.status);
      }
      throw new ApiError(`Unexpected error calculating winrate for ${traderAddress}`);
    }
  }

  private async countWinsFromEndpoint(
    traderAddress: string,
    endpoint: 'positions' | 'closed-positions',
    limit: number,
    sortBy: string,
    sortDirection: string,
    maxOffset: number
  ): Promise<{ wins: number; offset: number }> {
    let wins = 0;
    let offset = 0;
    let hasMore = true;

    while (hasMore && offset < maxOffset) {
      const response: AxiosResponse<ClosedPosition[]> = await axios.get(
        `${this.config.POLYMARKET_DATA_API_URL}/${endpoint}`,
        {
          params: {
            user: traderAddress,
            limit,
            offset,
            sortBy,
            sortDirection,
          },
          timeout: 15000,
        }
      );

      const positions = response.data;
      
      // Count wins until we hit a loss
      for (const position of positions) {
        if (position.curPrice === 1) {
          wins++;
        } else {
          // Hit a loss, stop counting wins
          hasMore = false;
          break;
        }
      }

      // If we didn't hit a loss, continue pagination
      if (hasMore) {
        hasMore = positions.length === limit;
        offset += limit;
        
        // Check if next offset would exceed maximum
        if (offset >= maxOffset) {
          console.log(`📊 [Pro] ${endpoint}: Reached maximum offset limit (${maxOffset}), stopping win counting`);
          hasMore = false;
        }
      }

    }

    return { wins, offset };
  }

  private async countLossesFromEndpoint(
    traderAddress: string,
    endpoint: 'positions' | 'closed-positions',
    limit: number,
    sortBy: string,
    sortDirection: string,
    startOffset: number,
    totalWins: number,
    maxOffset: number
  ): Promise<{ losses: number }> {
    let losses = 0;
    let offset = startOffset;
    let hasMore = true;

    while (hasMore && offset < maxOffset) {
      const response: AxiosResponse<ClosedPosition[]> = await axios.get(
        `${this.config.POLYMARKET_DATA_API_URL}/${endpoint}`,
        {
          params: {
            user: traderAddress,
            limit,
            offset,
            sortBy,
            sortDirection,
          },
          timeout: 15000,
        }
      );

      const positions = response.data;
      
      // Count losses
      for (const position of positions) {
        if (position.curPrice === 0) {
          losses++;
        }
      }

      // Early exit: if losses exceed 70% threshold, we can stop
      // If losses > totalWins * 0.43, then winrate < 70%
      if (losses > totalWins * 0.43) {
        console.log(`📊 [Pro] Early exit from ${endpoint}: losses (${losses}) exceed 70% threshold for wins (${totalWins})`);
        break;
      }

      // Check if we have more data and haven't hit early exit
      hasMore = positions.length === limit;
      offset += limit;
      
      // Check if next offset would exceed maximum
      if (offset >= maxOffset) {
        console.log(`📊 [Pro] ${endpoint}: Reached maximum offset limit (${maxOffset}), stopping loss counting`);
        hasMore = false;
      }

    }

    return { losses };
  }

  private isStillValidFor70Percent(wins: number, losses: number): boolean {
    // Check if we can still achieve 70% winrate
    // If losses > wins * 0.43, then winrate < 70%
    return losses <= wins * 0.43;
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

      // Add outcome text in brackets if available
      const outcomeText = data.outcomeText ? ` \\[${escapeMarkdownV2(data.outcomeText)}\\]` : '';

      if (data.isBuy) {
        // Buy format: counter prefix prefix 🟢 [Market Name](url) [Outcome] Odds | USDC | PnL | Winrate
        message = `${counterPrefix} ${prefix}${emoji} [${escapeMarkdownV2(data.marketName)}](${data.marketUrl})${outcomeText}
${escapeMarkdownV2(data.odds.toString())}% \\| ${usdcAmountText} \\| ${pnlWinrateText}`;
      } else {
        // Sell format: counter prefix prefix 🔴 [Market Name](url) [Outcome] Odds | USDC | PnL | Winrate
        message = `${counterPrefix} ${prefix}${emoji} [${escapeMarkdownV2(data.marketName)}](${data.marketUrl})${outcomeText}
${escapeMarkdownV2(data.odds.toString())}% \\| ${usdcAmountText} \\| ${pnlWinrateText}`;
      }

      await this.telegramBot.sendMessage(this.config.TELEGRAM_PRO_CHAT_ID, message, {
        parse_mode: "MarkdownV2",
        disable_web_page_preview: true,
      });
      publishFeedOut("pm-pulse", this.config.TELEGRAM_PRO_CHAT_ID, message, data);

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
