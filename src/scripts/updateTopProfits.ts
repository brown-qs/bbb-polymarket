import axios from "axios";
import { DatabaseService, TopProfitTraderData } from "../services/DatabaseService";

interface TopProfitTrader {
  proxyWallet: string;
  amount: number;
  pseudonym: string;
  name: string;
  bio: string;
  profileImage: string;
  profileImageOptimized: string;
}

async function updateTopProfits(): Promise<void> {
  const databaseService = new DatabaseService();
  
  try {
    console.log("🔄 Fetching top 100 profit traders from Polymarket...");
    
    const response = await axios.get<TopProfitTrader[]>(
      "https://lb-api.polymarket.com/profit?window=all&limit=100",
      {
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      }
    );

    const traders = response.data;
    console.log(`✅ Fetched ${traders.length} traders`);

    // Transform data for database
    const topProfitTraders: TopProfitTraderData[] = traders.map((trader, index) => ({
      address: trader.proxyWallet,
      rank: index + 1,
      totalPnl: trader.amount,
      pseudonym: trader.pseudonym,
      name: trader.name,
      bio: trader.bio,
      profileImage: trader.profileImage,
    }));

    // Sync to database
    await databaseService.syncTopProfitTraders(topProfitTraders);

    console.log(`💾 Synced ${topProfitTraders.length} traders to database`);
    
    // Show top 5 for verification
    console.log("\n🏆 Top 5 traders:");
    for (let i = 0; i < Math.min(5, traders.length); i++) {
      const trader = traders[i];
      if (trader) {
        console.log(`   ${i + 1}. ${trader.name || trader.pseudonym || 'Anonymous'} (${trader.proxyWallet}) - $${trader.amount.toLocaleString()}`);
      }
    }

  } catch (error) {
    console.error("❌ Error updating top profits:", error);
    if (axios.isAxiosError(error)) {
      console.error(`   Status: ${error.response?.status}`);
      console.error(`   Message: ${error.message}`);
    }
    process.exit(1);
  } finally {
    await databaseService.disconnect();
  }
}

// Run the script
updateTopProfits().catch((error) => {
  console.error("❌ Script failed:", error);
  process.exit(1);
});
