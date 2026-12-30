import { action, internalMutation, internalQuery, query } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { optionalUserId, requireUserId } from "./auth";
import { buildLedger, type LedgerInput } from "../lib/ledger";
import { buildTaxReport, findInSeries } from "./taxReport";
import { buildPortfolioHistory } from "../lib/portfolio-history";
import { dailyTradeFlows } from "../lib/fear-greed";
import {
  assetsToPrice,
  createPriceBook,
  impliedPrices,
  inEuros,
  startOfUtcDay,
  type PriceSeries,
} from "../lib/valuation";

/**
 * Version du moteur de calcul. L'incrémenter force la reconstruction de
 * toutes les séries au prochain affichage.
 *
 * 2 — grand livre unique, rendement pondéré par le temps, une série par compte.
 * 3 — frais de retrait Finary ignorés (rangés sans leur devise).
 * 4 — écriture sans doublon quand deux recalculs se chevauchent.
 * 5 — soldes par compte pour le dashboard.
 * 6 — positions par compte, en dollars et en euros historiques.
 * 7 — rapport fiscal enregistré avec les séries.
 * 8 — détail des opérations derrière les avertissements fiscaux.
 * 9 — frais Bitcoin comptés une fois, échanges via un service, faux jetons écartés.
 * 10 — swaps vers un jeton sans cours : prix déduit de l'échange.
 * 12 — coût des quantités cédées, pour le rendement de chaque actif.
 */
const ENGINE_VERSION = 12;

/** Périmètre du portefeuille entier. */
export const ALL_SCOPE = "all";

// ─── Lecture ──────────────────────────────────────────────────────────

/** Série quotidienne d'un périmètre : le portefeuille entier par défaut. */
export const listByUser = query({
  args: {
    scope: v.optional(v.string()),
    refreshToken: v.optional(v.number()),
  },
  handler: async (ctx, { scope }) => {
    const clerkId = await optionalUserId(ctx);
    if (!clerkId) return [];
    return await ctx.db
      .query("portfolioSnapshots")
      .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId).eq("scope", scope ?? ALL_SCOPE))
      .collect();
  },
});

export const getState = query({
  args: {},
  handler: async (ctx) => {
    const clerkId = await optionalUserId(ctx);
    if (!clerkId) return null;
    const state = await ctx.db
      .query("portfolioSnapshotState")
      .withIndex("by_user", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (!state) return null;
    // La page s'en sert pour ne pas relancer un recalcul déjà à jour : même
    // la vérification relit tout le grand livre.
    return { ...state, engineIsCurrent: state.engineVersion === ENGINE_VERSION };
  },
});

/**
 * Positions du portefeuille entier au dernier recalcul (prix de revient et
 * résultat réalisé), et soldes du grand livre compte par compte.
 */
export const listPositions = query({
  args: {},
  handler: async (ctx) => {
    const clerkId = await optionalUserId(ctx);
    if (!clerkId) return { positions: [], balances: [] };
    const rows = await ctx.db
      .query("portfolioPositions")
      .withIndex("by_user", (q) => q.eq("clerkId", clerkId))
      .collect();
    const shape = (row: (typeof rows)[number]) => ({
      asset: row.asset,
      quantity: row.quantity,
      costUsd: row.costUsd,
      realizedUsd: row.realizedUsd,
      disposedCostUsd: row.disposedCostUsd ?? null,
      costEur: row.costEur ?? null,
      realizedEur: row.realizedEur ?? null,
    });
    return {
      positions: rows.filter((row) => row.account === undefined).map(shape),
      balances: rows
        .filter((row) => row.account !== undefined)
        .map((row) => ({ account: row.account!, ...shape(row) })),
    };
  },
});

export const getStateInternal = internalQuery({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    return await ctx.db
      .query("portfolioSnapshotState")
      .withIndex("by_user", (q) => q.eq("clerkId", clerkId))
      .unique();
  },
});

// ─── Écriture ─────────────────────────────────────────────────────────

/**
 * Supprime ce qui n'appartient plus à la série d'un périmètre : les jours
 * hors de sa nouvelle plage. Par lots, pour rester sous les limites.
 */
export const pruneSnapshots = internalMutation({
  args: {
    clerkId: v.string(),
    scope: v.string(),
    fromDay: v.number(),
    toDay: v.number(),
  },
  handler: async (ctx, { clerkId, scope, fromDay, toDay }) => {
    const before = await ctx.db
      .query("portfolioSnapshots")
      .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId).eq("scope", scope).lt("dayUtc", fromDay))
      .take(1000);
    const after = await ctx.db
      .query("portfolioSnapshots")
      .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId).eq("scope", scope).gt("dayUtc", toDay))
      .take(1000);
    for (const doc of [...before, ...after]) await ctx.db.delete(doc._id);
    return { hasMore: before.length === 1000 || after.length === 1000 };
  },
});

/**
 * Supprime les séries des comptes qui n'existent plus. Un compte supprimé,
 * ou réimporté sous un autre identifiant, laissait sa série jour par jour
 * en base pour toujours. Les périmètres sont parcourus de proche en proche
 * sur l'index : une lecture par périmètre, pas par jour. Par lots.
 */
export const pruneOrphanScopes = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    const integrations = await ctx.db
      .query("integrations")
      .withIndex("by_user", (q) => q.eq("clerkUserId", clerkId))
      .collect();
    const valid = new Set([ALL_SCOPE, ...integrations.map((integration) => String(integration._id))]);

    let next = await ctx.db
      .query("portfolioSnapshots")
      .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId))
      .first();
    while (next) {
      const scope = next.scope;
      if (scope === undefined || !valid.has(scope)) {
        const rows = await ctx.db
          .query("portfolioSnapshots")
          .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId).eq("scope", scope))
          .take(1000);
        for (const row of rows) await ctx.db.delete(row._id);
        if (rows.length === 1000) return { hasMore: true };
      }
      if (scope === undefined) {
        next = await ctx.db
          .query("portfolioSnapshots")
          .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId))
          .first();
        continue;
      }
      next = await ctx.db
        .query("portfolioSnapshots")
        .withIndex("by_user_scope_day", (q) => q.eq("clerkId", clerkId).gt("scope", scope))
        .first();
    }
    return { hasMore: false };
  },
});

const positionFields = {
  asset: v.string(),
  quantity: v.number(),
  costUsd: v.number(),
  realizedUsd: v.number(),
  disposedCostUsd: v.number(),
  costEur: v.number(),
  realizedEur: v.number(),
};
const positionRow = v.object(positionFields);

type PositionRow = { asset: string; quantity: number; costUsd: number; realizedUsd: number; disposedCostUsd: number; costEur: number; realizedEur: number };

/** Réunit les positions en dollars et en euros d'un même périmètre. */
function mergePositions(
  usd: { asset: string; quantity: number; costUsd: number; realizedUsd: number; disposedCostUsd: number }[],
  eur: { asset: string; costUsd: number; realizedUsd: number }[]
): PositionRow[] {
  const inEur = new Map(eur.map((position) => [position.asset, position]));
  return usd
    .filter((position) => position.quantity > 1e-12 || Math.abs(position.realizedUsd) > 1e-9)
    .map((position) => ({
      ...position,
      // Le moteur nomme « Usd » la devise de son carnet : ici, des euros.
      costEur: inEur.get(position.asset)?.costUsd ?? 0,
      realizedEur: inEur.get(position.asset)?.realizedUsd ?? 0,
    }));
}

export const replacePositions = internalMutation({
  args: {
    clerkId: v.string(),
    positions: v.array(positionRow),
    accounts: v.array(v.object({ account: v.string(), ...positionFields })),
  },
  handler: async (ctx, { clerkId, positions, accounts }) => {
    const existing = await ctx.db
      .query("portfolioPositions")
      .withIndex("by_user", (q) => q.eq("clerkId", clerkId))
      .collect();
    for (const row of existing) await ctx.db.delete(row._id);
    const now = Date.now();
    for (const position of positions) {
      await ctx.db.insert("portfolioPositions", { clerkId, ...position, computedAt: now });
    }
    for (const position of accounts) {
      await ctx.db.insert("portfolioPositions", { clerkId, ...position, computedAt: now });
    }
  },
});

export const insertSnapshots = internalMutation({
  args: {
    clerkId: v.string(),
    scope: v.string(),
    snapshots: v.array(
      v.object({
        dayUtc: v.number(),
        valueUsd: v.number(),
        netInvestedUsd: v.number(),
        flowUsd: v.number(),
        profitPercent: v.number(),
        btcPercent: v.number(),
      })
    ),
  },
  handler: async (ctx, { clerkId, scope, snapshots }) => {
    const now = Date.now();
    for (const snapshot of snapshots) {
      // Écriture différentielle : un jour déjà écrit n'est réécrit que s'il
      // a changé. Le recalcul quotidien ne touche ainsi que les derniers
      // jours, au lieu de réécrire — et de renvoyer à tous les écrans —
      // l'historique entier. Deux recalculs simultanés ne dupliquent rien.
      const existing = await ctx.db
        .query("portfolioSnapshots")
        .withIndex("by_user_scope_day", (q) =>
          q.eq("clerkId", clerkId).eq("scope", scope).eq("dayUtc", snapshot.dayUtc)
        )
        .first();
      if (!existing) {
        await ctx.db.insert("portfolioSnapshots", { clerkId, scope, ...snapshot, computedAt: now });
        continue;
      }
      const changed = (Object.keys(snapshot) as (keyof typeof snapshot)[]).some(
        (field) => Math.abs((existing[field] ?? Number.NaN) - snapshot[field]) > 1e-9 || existing[field] === undefined
      );
      if (changed) await ctx.db.patch(existing._id, { ...snapshot, computedAt: now });
    }
  },
});

export const upsertState = internalMutation({
  args: {
    clerkId: v.string(),
    earliestEventDay: v.optional(v.number()),
    lastComputedDay: v.optional(v.number()),
    lastTradeAt: v.optional(v.number()),
    fingerprint: v.optional(v.string()),
    engineVersion: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("portfolioSnapshotState")
      .withIndex("by_user", (q) => q.eq("clerkId", args.clerkId))
      .unique();
    const payload = { ...args, updatedAt: Date.now() };
    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return existing._id;
    }
    return await ctx.db.insert("portfolioSnapshotState", payload);
  },
});

// ─── Recalcul ─────────────────────────────────────────────────────────

/**
 * Empreinte des données : si elle n'a pas bougé, les séries sont à jour.
 * Toutes les tables comptent — un dépôt ou un retrait change la
 * performance autant qu'un trade.
 *
 * Le contenu entier est haché, comptes compris : le nombre de lignes et la
 * date la plus récente ne suffisaient pas. Une conversion redatée, ou un
 * compte supprimé puis réimporté sous un autre identifiant, laissaient
 * l'un et l'autre intacts — et les positions périmées.
 */
function fingerprintOf(input: LedgerInput, accounts: string[]): string {
  const timestamps = [
    ...input.trades.map((row) => row.executedAt),
    ...(input.converts ?? []).map((row) => row.executedAt),
    ...(input.orders ?? []).map((row) => row.executedAt),
    ...input.deposits.map((row) => row.timestamp),
    ...input.withdrawals.map((row) => row.timestamp),
    ...(input.fiat ?? []).map((row) => row.timestamp),
  ];
  const latest = timestamps.reduce((max, ts) => Math.max(max, ts), 0);
  const counts = [
    input.trades.length,
    input.converts?.length ?? 0,
    input.orders?.length ?? 0,
    input.deposits.length,
    input.withdrawals.length,
    input.fiat?.length ?? 0,
  ];
  return `${counts.join("-")}@${latest}#${fnv1a(JSON.stringify([accounts, input]))}`;
}

/** Hachage FNV-1a 32 bits, en hexadécimal. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export const recomputeForUser = action({
  args: {
    force: v.optional(v.boolean()),
  },
  handler: async (ctx, { force }): Promise<{ status: string; days?: number; scopes?: number }> => {
    const clerkId = await requireUserId(ctx);
    const state: Doc<"portfolioSnapshotState"> | null = await ctx.runQuery(
      internal.portfolioSnapshots.getStateInternal,
      { clerkId }
    );
    const todayUtc = startOfUtcDay(Date.now());

    const { input, accounts }: { input: LedgerInput; accounts: string[] } = await ctx.runQuery(
      internal.ledgerData.loadLedgerInputInternal,
      { clerkId }
    );
    const fingerprint = fingerprintOf(input, accounts);

    const isUpToDate =
      state?.engineVersion === ENGINE_VERSION &&
      state.fingerprint === fingerprint &&
      state.lastComputedDay === todayUtc;
    if (!force && isUpToDate) return { status: "up-to-date" };

    // Séries des comptes disparus, et lignes de l'ancien moteur sans périmètre.
    let orphans: { hasMore: boolean } = { hasMore: true };
    while (orphans.hasMore) {
      orphans = await ctx.runMutation(internal.portfolioSnapshots.pruneOrphanScopes, { clerkId });
    }

    const operations = buildLedger(input);
    if (operations.length === 0) {
      // Comptes vidés ou supprimés : leurs positions ne doivent pas survivre.
      await ctx.runMutation(internal.portfolioSnapshots.replacePositions, { clerkId, positions: [], accounts: [] });
      await ctx.runMutation(internal.fearGreed.storeTradeFlows, { clerkId, days: [] });
      return { status: "no-events" };
    }
    const earliest = operations[0].timestamp;
    const fromDay = startOfUtcDay(earliest);

    // Cours manquants : la collecte est idempotente, seuls les jours absents
    // sont demandés aux sources.
    const symbols = Array.from(new Set([...assetsToPrice(operations), "BTC"]));
    for (const symbol of symbols) {
      await ctx.runAction(internal.priceHistory.backfillSymbol, { symbol, fromTs: earliest });
    }

    const prices: PriceSeries = {};
    for (const symbol of symbols) {
      prices[symbol] = await ctx.runQuery(internal.ledgerData.loadPriceSeriesInternal, {
        symbol,
        fromDay,
        toDay: todayUtc,
      });
    }
    // Le change sert dès le premier jour : on prend un peu d'avance pour
    // couvrir un week-end en début d'historique.
    const fx = await ctx.runQuery(internal.ledgerData.loadFxInternal, {
      fromDay: fromDay - 10 * 86_400_000,
      toDay: todayUtc,
    });
    const book = createPriceBook({ prices, fx, implied: impliedPrices(operations, fx) });
    const eurBook = inEuros(book);

    // Déclaration fiscale, calculée ici une fois et enregistrée : les écrans
    // la lisent en un document. Les actifs que la chaîne demande sont ceux
    // déjà chargés ; un actif manquant est lu à la demande.
    const report = await buildTaxReport(operations, fx, async (asset, day) => {
      if (!(asset in prices)) {
        prices[asset] = await ctx.runQuery(internal.ledgerData.loadPriceSeriesInternal, {
          symbol: asset,
          fromDay,
          toDay: todayUtc,
        });
      }
      return findInSeries(prices, asset, day);
    }, input.justifications ?? []);
    await ctx.runMutation(internal.taxReport.storeTaxReport, { clerkId, report: JSON.stringify(report) });

    // Achats et ventes par jour, pour les confronter à l'indice Fear & Greed.
    // Un seul document : l'écran n'a pas à relire les trades.
    await ctx.runMutation(internal.fearGreed.storeTradeFlows, {
      clerkId,
      days: dailyTradeFlows(operations, book),
    });

    // Rien de neuf depuis le dernier calcul, sinon la date : l'historique
    // passé est inchangé, seuls les derniers jours sont à réécrire. Relire
    // et comparer chaque jour de chaque compte coûtait des dizaines de
    // milliers de lectures par jour et par utilisateur.
    const onlyNewDays =
      !force &&
      state?.engineVersion === ENGINE_VERSION &&
      state.fingerprint === fingerprint &&
      state.lastComputedDay !== undefined;
    const rewriteFrom = onlyNewDays ? state!.lastComputedDay! - 86_400_000 : Number.NEGATIVE_INFINITY;

    const btcStart = book.usd("BTC", fromDay);

    const prune = async (scope: string, from: number, to: number) => {
      while (true) {
        const result: { hasMore: boolean } = await ctx.runMutation(internal.portfolioSnapshots.pruneSnapshots, {
          clerkId,
          scope,
          fromDay: from,
          toDay: to,
        });
        if (!result.hasMore) break;
      }
    };

    const scopes: (string | undefined)[] = [undefined, ...accounts];
    let days = 0;
    let globalPositions: PositionRow[] = [];
    const accountPositions: (PositionRow & { account: string })[] = [];
    for (const account of scopes) {
      const history = buildPortfolioHistory(operations, book, { account, todayUtc });
      if (history.points.length === 0) continue;
      // La même comptabilité en euros, pour les positions.
      const historyEur = buildPortfolioHistory(operations, eurBook, { account, todayUtc });
      const positions = mergePositions(history.positions, historyEur.positions);
      if (account === undefined) globalPositions = positions;
      else accountPositions.push(...positions.map((position) => ({ account, ...position })));
      const rows = history.points.map((point) => {
        const btc = book.usd("BTC", point.dayUtc);
        return {
          dayUtc: point.dayUtc,
          valueUsd: point.valueUsd,
          netInvestedUsd: point.netContributionsUsd,
          flowUsd: point.flowUsd,
          profitPercent: (point.twrIndex - 1) * 100,
          btcPercent: btc !== null && btcStart ? (btc / btcStart - 1) * 100 : 0,
        };
      });

      const toWrite = rows.filter((row) => row.dayUtc >= rewriteFrom);
      const CHUNK = 400;
      for (let i = 0; i < toWrite.length; i += CHUNK) {
        await ctx.runMutation(internal.portfolioSnapshots.insertSnapshots, {
          clerkId,
          scope: account ?? ALL_SCOPE,
          snapshots: toWrite.slice(i, i + CHUNK),
        });
      }
      await prune(account ?? ALL_SCOPE, rows[0].dayUtc, rows[rows.length - 1].dayUtc);
      days = Math.max(days, rows.length);
    }

    await ctx.runMutation(internal.portfolioSnapshots.replacePositions, {
      clerkId,
      positions: globalPositions,
      accounts: accountPositions,
    });

    await ctx.runMutation(internal.portfolioSnapshots.upsertState, {
      clerkId,
      earliestEventDay: fromDay,
      lastComputedDay: todayUtc,
      lastTradeAt: operations[operations.length - 1].timestamp,
      fingerprint,
      engineVersion: ENGINE_VERSION,
    });

    return { status: "rebuilt", days, scopes: scopes.length };
  },
});
