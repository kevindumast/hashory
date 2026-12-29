import { internalMutation, internalQuery, query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { optionalUserId } from "./auth";
import { withdrawalFee } from "../lib/ledger";

export const getByWithdrawId = internalQuery({
  args: {
    integrationId: v.id("integrations"),
    withdrawId: v.string(),
  },
  handler: async (ctx, args) => {
    const record = await ctx.db
      .query("withdrawals")
      .withIndex("by_integration_withdraw", (q) =>
        q.eq("integrationId", args.integrationId).eq("withdrawId", args.withdrawId)
      )
      .first();
    return record ?? null;
  },
});

/**
 * Frais d'un retrait enregistré. La synchronisation Binance lisait un champ
 * absent de l'API (`fee` au lieu de `transactionFee`) : ses retraits portent
 * `NaN`, que le grand livre comptait pour zéro — d'où un reste fantôme de
 * chaque actif retiré. Le brut conservé, lui, a la bonne valeur.
 */
export function storedWithdrawalFee(withdrawal: Pick<Doc<"withdrawals">, "fee" | "raw">): number {
  if (Number.isFinite(withdrawal.fee)) return withdrawal.fee;
  const raw = Number((withdrawal.raw as { transactionFee?: unknown } | undefined)?.transactionFee);
  return Number.isFinite(raw) && raw >= 0 ? raw : 0;
}

export const listByUser = query({
  args: {
    limit: v.optional(v.number()),
    refreshToken: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    void args.refreshToken;
    const clerkId = await optionalUserId(ctx);
    if (!clerkId) return [];

    const integrations = await ctx.db
      .query("integrations")
      .withIndex("by_user", (q) => q.eq("clerkUserId", clerkId))
      .collect();

    if (integrations.length === 0) return [];

    const integrationMap = new Map(integrations.map((i) => [i._id, i]));
    const records: Array<{
      _id: Id<"withdrawals">;
      integrationId: Id<"integrations">;
      coin: string;
      amount: number;
      network?: string;
      status: string;
      address?: string;
      addressTag?: string;
      applyTime: number;
      updateTime?: number;
      fee: number;
      txId?: string;
      counterparty?: string;
      protocol?: string;
      withdrawId: string;
    }> = [];

    for (const integration of integrations) {
      const withdrawals = await ctx.db
        .query("withdrawals")
        .withIndex("by_integration", (q) => q.eq("integrationId", integration._id))
        .collect();
      for (const withdrawal of withdrawals) {
        records.push({
          _id: withdrawal._id,
          integrationId: integration._id,
          coin: withdrawal.coin,
          amount: withdrawal.amount,
          network: withdrawal.network ?? undefined,
          status: withdrawal.status,
          address: withdrawal.address ?? undefined,
          addressTag: withdrawal.addressTag ?? undefined,
          applyTime: withdrawal.applyTime,
          updateTime: withdrawal.updateTime ?? undefined,
          fee: storedWithdrawalFee(withdrawal),
          txId: withdrawal.txId ?? undefined,
          counterparty: withdrawal.counterparty,
          protocol: withdrawal.protocol || undefined,
          withdrawId: withdrawal.withdrawId,
        });
      }
    }

    records.sort((a, b) => b.applyTime - a.applyTime);
    const limited = args.limit ? records.slice(0, args.limit) : records;

    return limited.map((record) => {
      const integration = integrationMap.get(record.integrationId)!;
      return {
        _id: record._id,
        integrationId: record.integrationId,
        provider: integration.provider,
        providerDisplayName: integration.displayName ?? integration.provider,
        coin: record.coin,
        amount: record.amount,
        network: record.network ?? null,
        status: record.status,
        address: record.address ?? null,
        addressTag: record.addressTag ?? null,
        applyTime: record.applyTime,
        updateTime: record.updateTime ?? null,
        // Même règle que le grand livre : sans elle, des frais Finary en euros
        // s'affichaient comme des BTC (60 000 $ de frais dans la rétrospective).
        fee: withdrawalFee(record, integration.provider),
        txId: record.txId ?? null,
        counterparty: record.counterparty ?? null,
        protocol: record.protocol ?? null,
        withdrawId: record.withdrawId,
      };
    });
  },
});

export const listAssetsByIntegration = internalQuery({
  args: {
    integrationId: v.id("integrations"),
  },
  handler: async (ctx, args) => {
    const withdrawals = await ctx.db
      .query("withdrawals")
      .withIndex("by_integration", (q) => q.eq("integrationId", args.integrationId))
      .collect();

    const assets = new Set<string>();
    for (const withdrawal of withdrawals) {
      if (withdrawal.coin) assets.add(withdrawal.coin.toUpperCase());
    }
    return Array.from(assets);
  },
});

export const insert = internalMutation({
  args: {
    integrationId: v.id("integrations"),
    withdrawal: v.object({
      withdrawId: v.string(),
      txId: v.optional(v.string()),
      coin: v.string(),
      amount: v.number(),
      network: v.optional(v.string()),
      address: v.optional(v.string()),
      addressTag: v.optional(v.string()),
      fee: v.number(),
      status: v.string(),
      applyTime: v.number(),
      updateTime: v.optional(v.number()),
      raw: v.optional(v.any()),
      createdAt: v.number(),
    }),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("withdrawals")
      .withIndex("by_integration_withdraw", (q) =>
        q.eq("integrationId", args.integrationId).eq("withdrawId", args.withdrawal.withdrawId)
      )
      .first();

    if (existing) return existing._id;

    return await ctx.db.insert("withdrawals", {
      integrationId: args.integrationId,
      withdrawId: args.withdrawal.withdrawId,
      txId: args.withdrawal.txId,
      coin: args.withdrawal.coin,
      amount: args.withdrawal.amount,
      network: args.withdrawal.network,
      address: args.withdrawal.address,
      addressTag: args.withdrawal.addressTag,
      fee: args.withdrawal.fee,
      status: args.withdrawal.status,
      applyTime: args.withdrawal.applyTime,
      updateTime: args.withdrawal.updateTime,
      raw: args.withdrawal.raw,
      createdAt: args.withdrawal.createdAt,
    });
  },
});
