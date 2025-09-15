-- CreateEnum
CREATE TYPE "public"."AlertType" AS ENUM ('FRESHIE', 'TOP_PROFIT', 'HIGH_WINRATE', 'REGULAR');

-- CreateTable
CREATE TABLE "public"."top_profit_traders" (
    "id" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "totalPnl" DOUBLE PRECISION NOT NULL,
    "pseudonym" TEXT,
    "name" TEXT,
    "bio" TEXT,
    "profileImage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "top_profit_traders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."markets" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "markets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."trades" (
    "id" TEXT NOT NULL,
    "transactionHash" TEXT,
    "traderAddress" TEXT NOT NULL,
    "usdcAmount" DOUBLE PRECISION NOT NULL,
    "tokenAmount" DOUBLE PRECISION NOT NULL,
    "odds" INTEGER NOT NULL,
    "isBuy" BOOLEAN NOT NULL,
    "exchangeType" TEXT NOT NULL,
    "traderRole" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "marketId" TEXT,
    "alertType" "public"."AlertType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."market_stats" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "totalTrades" INTEGER NOT NULL DEFAULT 0,
    "totalVolume" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastTradeAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."trader_stats" (
    "id" TEXT NOT NULL,
    "traderAddress" TEXT NOT NULL,
    "totalTrades" INTEGER NOT NULL DEFAULT 0,
    "totalVolume" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "winrate" DOUBLE PRECISION,
    "totalPnl" DOUBLE PRECISION,
    "lastTradeAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trader_stats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "top_profit_traders_address_key" ON "public"."top_profit_traders"("address");

-- CreateIndex
CREATE UNIQUE INDEX "markets_question_key" ON "public"."markets"("question");

-- CreateIndex
CREATE UNIQUE INDEX "market_stats_marketId_key" ON "public"."market_stats"("marketId");

-- CreateIndex
CREATE UNIQUE INDEX "trader_stats_traderAddress_key" ON "public"."trader_stats"("traderAddress");

-- AddForeignKey
ALTER TABLE "public"."trades" ADD CONSTRAINT "trades_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "public"."markets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."market_stats" ADD CONSTRAINT "market_stats_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "public"."markets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
