import axios, { AxiosResponse } from 'axios';
import dotenv from 'dotenv';
import { PolymarketApiResponse, ApiError } from './types/index.js';

// Load environment variables
dotenv.config();

const POLYMARKET_API_URL = process.env.POLYMARKET_API_URL || 'https://gamma-api.polymarket.com';

// Test addresses (you can replace these with real addresses)
const TEST_ADDRESSES: readonly string[] = [
  '0x1234567890123456789012345678901234567890', // Replace with a real address
  '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd', // Replace with a real address
] as const;

async function testPolymarketAPI(): Promise<void> {
  console.log('🧪 Testing Polymarket API...');
  console.log(`📡 API URL: ${POLYMARKET_API_URL}`);

  for (const address of TEST_ADDRESSES) {
    try {
      console.log(`\n🔍 Testing address: ${address}`);

      const response: AxiosResponse<PolymarketApiResponse> = await axios.get(
        `${POLYMARKET_API_URL}/traded`,
        {
          params: { user: address },
          timeout: 10000
        }
      );

      const marketCount = response.data.traded || 0;
      console.log(`✅ Markets traded: ${marketCount}`);

      if (marketCount < 10) {
        console.log(`👶 This would be considered a "Freshie"!`);
      } else {
        console.log(`👨‍💼 Experienced trader`);
      }

    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error(`❌ Error testing ${address}:`, error.message);
        if (error.response) {
          console.error(`   Status: ${error.response.status}`);
          console.error(`   Data:`, error.response.data);
        }
      } else {
        console.error(`❌ Unexpected error testing ${address}:`, error);
      }
    }
  }
}

// Run the test
testPolymarketAPI().catch((error) => {
  console.error('❌ API test failed:', error);
  process.exit(1);
});
