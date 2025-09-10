import TelegramBot from "node-telegram-bot-api";
import { Config, TradeAnalysis, ExchangeType, TraderRole } from "../types";
export declare class ProModule {
    private readonly config;
    private readonly telegramBot;
    private readonly topProfitsData;
    private readonly proTelegramChatId;
    constructor(config: Config, telegramBot: TelegramBot | null, proTelegramChatId: string);
    checkAndNotifyPro(traderAddress: string, tradeAnalysis: TradeAnalysis, exchangeType: ExchangeType, traderRole: TraderRole): Promise<boolean>;
    private getTopProfitRank;
    private loadTopProfitsData;
    private calculateWinrate;
    private getMarketInfo;
    private sendTelegramNotification;
    private getRankEmoji;
}
//# sourceMappingURL=ProModule.d.ts.map