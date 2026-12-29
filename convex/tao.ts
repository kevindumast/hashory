import { action } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { api, internal } from "./_generated/api";
import { decryptSecret } from "./utils/encryption";
import { requireUserId } from "./auth";
import { rejectedDataProviderKey, requireDataProviderKey } from "./dataProviderKeys";
import { parseTaoTransfers, taoTransfersUrl, type TaoTransferResponse } from "../lib/taostats";

interface SyncCursor {
  lastBlockNumber: number;
}

export const syncTaoWallet = action({
  args: {
    integrationId: v.id("integrations"),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireUserId(ctx);
    const integration = await ctx.runQuery(internal.integrations.getByIdInternal, {
      integrationId: args.integrationId,
    });

    if (!integration || integration.clerkUserId !== clerkUserId) {
      throw new Error("Integration not found");
    }

    if (integration.provider !== "tao") {
      throw new Error("Cette intégration n'est pas de type TAO");
    }

    // La clé de l'utilisateur, jamais celle de l'hébergeur.
    const apiKey = await requireDataProviderKey(ctx, clerkUserId, "taostats");

    const walletAddress = decryptSecret(integration.encryptedCredentials.apiKey);
    if (!walletAddress) {
      throw new Error("Wallet address not found");
    }

    await ctx.runMutation(internal.integrations.updateSyncStatus, {
      integrationId: args.integrationId,
      syncStatus: "syncing",
    });

    try {
      const dataset = "tao_transactions";
      const scope = walletAddress;

      const state = await ctx.runQuery(api.integrations.getSyncState, {
        integrationId: args.integrationId,
        dataset,
        scope,
      });

      const previousCursor = (state?.cursor ?? null) as SyncCursor | null;
      const lastBlockNumber = previousCursor?.lastBlockNumber ?? 0;

      let newMaxBlockNumber = lastBlockNumber;
      let page: number | null = 1;
      const chargedExtrinsics = new Set<string>();

      while (page !== null) {
        const response: Response = await fetch(taoTransfersUrl(walletAddress, lastBlockNumber, page), {
          headers: { Authorization: apiKey, Accept: "application/json" },
          signal: AbortSignal.timeout(30_000),
        });
        if (response.status === 401 || response.status === 403) {
          throw rejectedDataProviderKey("taostats");
        }
        if (response.status === 429) {
          throw new ConvexError({
            message: "TaoStats limite le nombre de requêtes de votre clé : réessayez dans quelques minutes.",
          });
        }
        if (!response.ok) {
          console.error("[tao] réponse TaoStats", response.status, (await response.text()).slice(0, 300));
          throw new ConvexError({ message: `TaoStats ne répond pas correctement (erreur ${response.status}).` });
        }

        const { data, pagination } = (await response.json()) as TaoTransferResponse;
        // Une réponse d'un autre format ne doit pas passer pour « aucun virement ».
        if (!Array.isArray(data)) {
          throw new ConvexError({ message: "TaoStats a renvoyé une réponse inattendue." });
        }

        for (const transfer of data) {
          newMaxBlockNumber = Math.max(newMaxBlockNumber, transfer.block_number);
        }

        const { deposits, withdrawals } = parseTaoTransfers(data, walletAddress, chargedExtrinsics);
        if (deposits.length > 0 || withdrawals.length > 0) {
          await ctx.runMutation(api.blockchainSync.bulkInsertTransactions, {
            integrationId: args.integrationId,
            deposits,
            withdrawals,
          });
        }

        page = data.length > 0 ? (pagination?.next_page ?? null) : null;
      }

      const newCursor: SyncCursor = { lastBlockNumber: newMaxBlockNumber };

      await ctx.runMutation(internal.integrations.updateSyncState, {
        integrationId: args.integrationId,
        dataset,
        scope,
        cursor: newCursor,
      });

      await ctx.runMutation(internal.integrations.updateSyncStatus, {
        integrationId: args.integrationId,
        syncStatus: "synced",
      });

      // Date de dernière réussite : c'est elle qui permet de savoir quand
      // une source doit être resynchronisée.
      await ctx.runMutation(internal.integrations.updateMetadata, {
        integrationId: args.integrationId,
        lastSyncedAt: Date.now(),
      });
    } catch (error) {
      await ctx.runMutation(internal.integrations.updateSyncStatus, {
        integrationId: args.integrationId,
        syncStatus: "error",
      });
      throw error;
    }
  },
});
