import { PrismaClient } from '@prisma/client';

export enum AlertType {
  FRESHIE = 'FRESHIE',
  TOP_PROFIT = 'TOP_PROFIT',
  HIGH_WINRATE = 'HIGH_WINRATE',
  REGULAR = 'REGULAR'
}

export interface TradeData {
  transactionHash: string;
  traderAddress: string;
  usdcAmount: number;
  tokenAmount: number;
  odds: number;
  isBuy: boolean;
  exchangeType: string;
  traderRole: string;
  assetId: string;
  marketQuestion: string;
  marketUrl: string;
  alertType: AlertType;
}

export interface TopProfitTraderData {
  address: string;
  rank: number;
  totalPnl: number;
  pseudonym: string;
  name: string;
  bio: string;
  profileImage: string;
}

export class DatabaseService {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  // Market operations
  async getOrCreateMarket(question: string, url: string) {
    try {
      return await this.prisma.market.upsert({
        where: { question },
        update: { 
          url,
          updatedAt: new Date()
        },
        create: { 
          question,
          url
        }
      });
    } catch (error) {
      console.error('❌ [Database] Error managing market:', error);
      throw error;
    }
  }

  // Trade operations
  async createTrade(tradeData: TradeData) {
    try {
      // Get or create market
      const market = await this.getOrCreateMarket(
        tradeData.marketQuestion,
        tradeData.marketUrl
      );

      // Create trade
      const trade = await this.prisma.trade.create({
        data: {
          transactionHash: tradeData.transactionHash,
          traderAddress: tradeData.traderAddress,
          usdcAmount: tradeData.usdcAmount,
          tokenAmount: tradeData.tokenAmount,
          odds: tradeData.odds,
          isBuy: tradeData.isBuy,
          exchangeType: tradeData.exchangeType,
          traderRole: tradeData.traderRole,
          assetId: tradeData.assetId,
          marketId: market.id,
          alertType: tradeData.alertType,
        }
      });

      // Update market stats
      await this.updateMarketStats(market.id, tradeData.usdcAmount);
      
      // Update trader stats
      await this.updateTraderStats(tradeData.traderAddress, tradeData.usdcAmount);

      return trade;
    } catch (error) {
      console.error('❌ [Database] Error creating trade:', error);
      throw error;
    }
  }

  async getTradeCountByMarket(question: string): Promise<number> {
    try {
      const market = await this.prisma.market.findUnique({
        where: { question },
        include: { trades: true }
      });
      
      return market?.trades.length || 0;
    } catch (error) {
      console.error('❌ [Database] Error getting trade count:', error);
      return 0;
    }
  }

  // Top profit traders operations
  async syncTopProfitTraders(traders: TopProfitTraderData[]) {
    try {
      // Clear existing data
      await this.prisma.topProfitTrader.deleteMany({});
      
      // Insert new data
      await this.prisma.topProfitTrader.createMany({
        data: traders.map(trader => ({
          address: trader.address,
          rank: trader.rank,
          totalPnl: trader.totalPnl,
          pseudonym: trader.pseudonym,
          name: trader.name,
          bio: trader.bio,
          profileImage: trader.profileImage,
        }))
      });

      console.log(`✅ [Database] Synced ${traders.length} top profit traders`);
    } catch (error) {
      console.error('❌ [Database] Error syncing top profit traders:', error);
      throw error;
    }
  }

  async getTopProfitTrader(address: string) {
    try {
      return await this.prisma.topProfitTrader.findUnique({
        where: { address: address.toLowerCase() }
      });
    } catch (error) {
      console.error('❌ [Database] Error getting top profit trader:', error);
      return null;
    }
  }

  // Statistics operations
  async updateMarketStats(marketId: string, usdcAmount: number) {
    try {
      await this.prisma.marketStats.upsert({
        where: { marketId },
        update: {
          totalTrades: { increment: 1 },
          totalVolume: { increment: usdcAmount },
          lastTradeAt: new Date(),
          updatedAt: new Date()
        },
        create: {
          marketId,
          totalTrades: 1,
          totalVolume: usdcAmount,
          lastTradeAt: new Date()
        }
      });
    } catch (error) {
      console.error('❌ [Database] Error updating market stats:', error);
    }
  }

  async updateTraderStats(traderAddress: string, usdcAmount: number) {
    try {
      await this.prisma.traderStats.upsert({
        where: { traderAddress },
        update: {
          totalTrades: { increment: 1 },
          totalVolume: { increment: usdcAmount },
          lastTradeAt: new Date(),
          updatedAt: new Date()
        },
        create: {
          traderAddress,
          totalTrades: 1,
          totalVolume: usdcAmount,
          lastTradeAt: new Date()
        }
      });
    } catch (error) {
      console.error('❌ [Database] Error updating trader stats:', error);
    }
  }

  async updateTraderWinrate(traderAddress: string, winrate: number) {
    try {
      await this.prisma.traderStats.update({
        where: { traderAddress },
        data: { 
          winrate,
          updatedAt: new Date()
        }
      });
    } catch (error) {
      console.error('❌ [Database] Error updating trader winrate:', error);
    }
  }

  async updateTraderPnl(traderAddress: string, totalPnl: number) {
    try {
      await this.prisma.traderStats.update({
        where: { traderAddress },
        data: { 
          totalPnl,
          updatedAt: new Date()
        }
      });
    } catch (error) {
      console.error('❌ [Database] Error updating trader PnL:', error);
    }
  }

  // Analytics
  async getMarketAnalytics(question: string) {
    try {
      const market = await this.prisma.market.findUnique({
        where: { question },
        include: {
          trades: true,
          marketStats: true
        }
      });
      
      return market;
    } catch (error) {
      console.error('❌ [Database] Error getting market analytics:', error);
      return null;
    }
  }

  async getTraderAnalytics(traderAddress: string) {
    try {
      const trader = await this.prisma.traderStats.findUnique({
        where: { traderAddress }
      });
      
      return trader;
    } catch (error) {
      console.error('❌ [Database] Error getting trader analytics:', error);
      return null;
    }
  }

  // Check if top 100 trader has already been alerted for this market
  async hasTop100TraderBeenAlertedForMarket(traderAddress: string, assetId: string): Promise<boolean> {
    try {
      // Calculate 10 minutes ago from now
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
      
      const existingTrade = await this.prisma.trade.findFirst({
        where: {
          traderAddress: traderAddress,
          alertType: AlertType.TOP_PROFIT,
          assetId: assetId,
          createdAt: {
            gte: tenMinutesAgo // Only find trades created within the last 10 minutes
          }
        }
      });
      
      return existingTrade !== null;
    } catch (error) {
      console.error('❌ [Database] Error checking top 100 trader alert:', error);
      return false; // If error, allow the alert to proceed
    }
  }

  async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
