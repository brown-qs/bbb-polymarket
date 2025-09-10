# Scripts

This directory contains utility scripts for the Polymarket Alert System.

## updateTopProfits.ts

Fetches the top 100 profit traders from Polymarket's API and updates the `topProfits.json` file.

### Usage

```bash
npm run update-top-profits
```

### What it does

1. Fetches data from `https://lb-api.polymarket.com/profit?window=all&limit=100`
2. Extracts wallet addresses sorted by profit amount
3. Updates `src/data/topProfits.json` with the new list
4. Shows top 5 traders for verification

### API Response Format

The API returns an array of trader objects with the following structure:

```typescript
{
  proxyWallet: string;        // Wallet address
  amount: number;            // Total profit amount
  pseudonym: string;         // Generated pseudonym
  name: string;              // Display name
  bio: string;               // Bio text
  profileImage: string;      // Profile image URL
  profileImageOptimized: string; // Optimized image URL
}
```

### Output

The script updates `topProfits.json` with a simple array of wallet addresses:

```json
{
  "topProfits": [
    "0x56687bf447db6ffa42ffe2204a05edaa20f55839",
    "0x1f2dd6d473f3e824cd2f8a89d9c69fb96f6ad0cf",
    ...
  ],
  "lastUpdated": "2024-01-01T00:00:00.000Z",
  "description": "..."
}
```

### Scheduling

You can run this script periodically (e.g., daily) to keep the top profits list up to date. Consider setting up a cron job or scheduled task for automated updates.
