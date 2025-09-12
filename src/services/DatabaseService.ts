import { PrismaClient } from '@prisma/client';

export class DatabaseService {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  async incrementTradeCount(question: string): Promise<number> {
    try {
      const result = await this.prisma.tradeCount.upsert({
        where: { question },
        update: { 
          count: { increment: 1 },
          updatedAt: new Date()
        },
        create: { 
          question,
          count: 1
        }
      });
      
      return result.count;
    } catch (error) {
      console.error('❌ [Database] Error incrementing trade count:', error);
      return 1; // Fallback to 1 if database fails
    }
  }

  async getTradeCount(question: string): Promise<number> {
    try {
      const result = await this.prisma.tradeCount.findUnique({
        where: { question }
      });
      
      return result?.count || 0;
    } catch (error) {
      console.error('❌ [Database] Error getting trade count:', error);
      return 0; // Fallback to 0 if database fails
    }
  }

  async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
