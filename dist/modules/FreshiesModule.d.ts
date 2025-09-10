import TelegramBot from "node-telegram-bot-api";
import { Config, TradeAnalysis, ExchangeType, TraderRole } from "../types";
export declare class FreshiesModule {
    private readonly config;
    private readonly telegramBot;
    constructor(config: Config, telegramBot: TelegramBot | null);
    checkAndNotifyFreshie(traderAddress: string, tradeAnalysis: TradeAnalysis, exchangeType: ExchangeType, traderRole: TraderRole): Promise<boolean>;
    private getTraderMarketCount;
    private getMarketInfo;
    private sendTelegramNotification;
}
//# sourceMappingURL=FreshiesModule.d.ts.map