import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { authedUser, parse, requireAuth } from "../lib/http.js";
import {
  emissionMultiplierBps,
  globalEmittedToday,
  playerEmittedToday
} from "../services/emission.js";
import { balances, history } from "../services/ledger.js";
import { formatJelly, jellyAmount } from "../services/money.js";

function utcMidnight(): string {
  const at = new Date();
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) + 86_400_000).toISOString();
}

export async function economyRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/economy", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const jellyUnits = balances(userId).jelly;
    const usedToday = playerEmittedToday(userId);

    return reply.send({
      balances: {
        jelly: jellyAmount(jellyUnits)
      },
      emission: {
        usedToday: jellyAmount(usedToday),
        dailyCap: jellyAmount(config.emission.dailyPlayerCapUnits),
        remainingToday: jellyAmount(
          Math.max(0, config.emission.dailyPlayerCapUnits - usedToday)
        ),
        resetsAt: utcMidnight(),
        multiplierBps: emissionMultiplierBps()
      }
    });
  });

  app.get("/v1/economy/history", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const query = parse(
      z.object({
        limit: z.coerce.number().int().min(1).max(200).default(50)
      }),
      request.query
    );

    return reply.send({
      currency: "jelly",
      entries: history(userId, "jelly", query.limit).map((entry) => ({
        ...entry,
        amount: formatJelly(entry.delta),
        balanceAfter: formatJelly(entry.balanceAfter)
      }))
    });
  });

  /**
   * Public token metadata for the client: mint, supply, emission caps and the
   * current halving multiplier. Never expose secrets here.
   */
  app.get("/v1/token", async (_request, reply) => {
    const mint = config.solana.jellyMint;

    return reply.send({
      token: {
        name: config.token.name,
        symbol: config.token.symbol,
        decimals: config.solana.jellyDecimals,
        chain: "solana",
        cluster: config.solana.cluster,
        mint: mint || null,
        explorerUrl: mint
          ? `${config.solana.explorerBase}/token/${mint}`
          : null,
        totalSupply: jellyAmount(config.token.totalSupplyUnits),
        playRewardsPool: jellyAmount(config.token.playRewardsPoolUnits)
      },
      emission: {
        epochStart: config.emission.epochStart,
        halvingDays: config.emission.halvingDays,
        multiplierBps: emissionMultiplierBps(),
        dailyPlayerCap: jellyAmount(config.emission.dailyPlayerCapUnits),
        dailyGlobalCap: jellyAmount(config.emission.dailyGlobalCapUnits),
        globalUsedToday: jellyAmount(globalEmittedToday())
      },
      withdrawalsEnabled: config.withdrawalsEnabled
    });
  });
}
