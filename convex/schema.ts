import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.optional(v.string()),
    displayName: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_clerk_id", ["clerkId"]),
  trades: defineTable({
    integrationId: v.id("integrations"),
    providerTradeId: v.string(),
    providerOrderId: v.optional(v.string()), // Binance orderId for deduplication with orders table
    /** Ancien lien vers la table `portfolios`, supprimée ; plus écrit. */
    portfolioId: v.optional(v.string()),
    tradeType: v.optional(v.union(v.literal("SPOT"), v.literal("CONVERT"), v.literal("FIAT"), v.literal("DUST"))),
    symbol: v.string(),
    side: v.union(v.literal("BUY"), v.literal("SELL")),
    quantity: v.number(),
    price: v.number(),
    quoteQuantity: v.optional(v.number()),
    fee: v.optional(v.number()),
    feeAsset: v.optional(v.string()),
    isMaker: v.boolean(),
    executedAt: v.number(),
    // FROM -> TO fields for clear exchange display
    fromAsset: v.optional(v.string()),
    fromAmount: v.optional(v.number()),
    toAsset: v.optional(v.string()),
    toAmount: v.optional(v.number()),
    raw: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_trade", ["integrationId", "providerTradeId"])
    .index("by_integration_order", ["integrationId", "providerOrderId"]),
  orders: defineTable({
    integrationId: v.id("integrations"),
    providerOrderId: v.string(), // Binance orderId
    symbol: v.string(),
    side: v.union(v.literal("BUY"), v.literal("SELL")),
    orderType: v.string(), // LIMIT, MARKET, TAKE_PROFIT_LIMIT, STOP_LOSS_LIMIT, etc.
    status: v.string(), // FILLED, PARTIALLY_FILLED, CANCELED, etc.
    quantity: v.number(), // executedQty
    price: v.number(), // average execution price
    quoteQuantity: v.number(), // cummulativeQuoteQty
    executedAt: v.number(), // updateTime (when filled)
    fromAsset: v.optional(v.string()),
    fromAmount: v.optional(v.number()),
    toAsset: v.optional(v.string()),
    toAmount: v.optional(v.number()),
    raw: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_order", ["integrationId", "providerOrderId"]),
  convertTrades: defineTable({
    integrationId: v.id("integrations"),
    providerTradeId: v.string(), // convert:{orderId}
    orderStatus: v.string(), // SUCCESS, PROCESS, FAIL
    fromAsset: v.string(),
    fromAmount: v.number(),
    toAsset: v.string(),
    toAmount: v.number(),
    price: v.number(),
    inversePrice: v.optional(v.number()),
    fee: v.optional(v.number()),
    feeAsset: v.optional(v.string()),
    executedAt: v.number(),
    raw: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_trade", ["integrationId", "providerTradeId"]),
  integrations: defineTable({
    clerkUserId: v.string(),
    provider: v.string(),
    displayName: v.optional(v.string()),
    readOnly: v.boolean(),
    encryptedCredentials: v.object({
      apiKey: v.string(),
      apiSecret: v.string(),
      passphrase: v.optional(v.string()),
    }),
    scopes: v.optional(v.array(v.string())),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastSyncedAt: v.optional(v.number()),
    syncStatus: v.optional(v.union(v.literal("idle"), v.literal("syncing"), v.literal("synced"), v.literal("error"))),
    /**
     * Début de la synchronisation en cours. `updatedAt` ne pouvait pas jouer
     * ce rôle : n'importe quelle écriture le déplace, y compris pendant la
     * synchronisation, ce qui rajeunissait sans cesse une synchronisation
     * bloquée.
     */
    syncStartedAt: v.optional(v.number()),
    /**
     * Tâches planifiées par la synchronisation en cours, dans l'ordre où
     * elles ont été lancées. C'est ce qui permet de répondre à « est-ce
     * normal que ça tourne encore ? » : leur état vient du planificateur,
     * pas d'une supposition sur la durée. C'est aussi ce qu'un arrêt annule.
     *
     * Stockées en texte : le type d'identifiant des tables système n'est pas
     * exposé par le schéma applicatif.
     */
    syncJobIds: v.optional(v.array(v.string())),
    accountCreatedAt: v.optional(v.number()),
    /**
     * Clôture du compte chez la plateforme, saisie par l'utilisateur. Le
     * formulaire 3916-bis la demande, et un compte clôturé avant l'année
     * déclarée n'est plus à déclarer.
     */
    closedAt: v.optional(v.number()),
    /**
     * Synchronisation automatique. Absent ou vrai = active : les comptes
     * existants ne changent pas de comportement. Mise à faux pour un compte
     * dormant, dont on veut garder l'historique sans plus l'interroger.
     */
    syncEnabled: v.optional(v.boolean()),
    /**
     * Mode d'alimentation, pour une plateforme qui accepte les deux (KuCoin) :
     * « file » = historique importé depuis ses exports, sans clé ni
     * synchronisation. Absent = le mode de la plateforme (`lib/providers`).
     */
    source: v.optional(v.union(v.literal("api"), v.literal("file"))),
  })
    .index("by_user", ["clerkUserId"])
    .index("by_user_provider", ["clerkUserId", "provider"]),
  integrationSyncStates: defineTable({
    integrationId: v.id("integrations"),
    dataset: v.string(),
    scope: v.string(),
    cursor: v.string(),
    updatedAt: v.number(),
  }).index("by_integration_dataset_scope", ["integrationId", "dataset", "scope"]),
  deposits: defineTable({
    integrationId: v.id("integrations"),
    depositId: v.string(),
    txId: v.optional(v.string()),
    coin: v.string(),
    amount: v.number(),
    network: v.optional(v.string()),
    status: v.string(),
    address: v.optional(v.string()),
    addressTag: v.optional(v.string()),
    insertTime: v.number(),
    confirmedTime: v.optional(v.number()),
    /**
     * Commission prélevée sur l'entrée, dans la devise du dépôt.
     *
     * Un retrait en portait déjà une ; un dépôt n'en portait aucune, alors
     * qu'un virement en euros ou un achat par carte en prélève bel et bien.
     * Le montant crédité s'en trouvait surévalué d'autant.
     */
    fee: v.optional(v.number()),
    /** Adresse émettrice, pour un dépôt lu sur la blockchain. */
    counterparty: v.optional(v.string()),
    /** DEX ou service identifié pour la transaction (Uniswap, Jupiter…). */
    protocol: v.optional(v.string()),
    raw: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_deposit", ["integrationId", "depositId"]),
  withdrawals: defineTable({
    integrationId: v.id("integrations"),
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
    /** Adresse destinataire (le contrat appelé, pour un swap). */
    counterparty: v.optional(v.string()),
    protocol: v.optional(v.string()),
    raw: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_withdraw", ["integrationId", "withdrawId"]),
  fiatTransactions: defineTable({
    integrationId: v.id("integrations"),
    orderId: v.string(),
    source: v.union(v.literal("fiat_orders"), v.literal("fiat_payments")),
    txType: v.union(v.literal("0"), v.literal("1")),
    fiatCurrency: v.string(),
    fiatAmount: v.number(),
    cryptoCurrency: v.optional(v.string()),
    cryptoAmount: v.optional(v.number()),
    price: v.optional(v.number()),
    fee: v.optional(v.number()),
    method: v.optional(v.string()),
    status: v.string(),
    createTime: v.number(),
    updateTime: v.number(),
    raw: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_order", ["integrationId", "orderId"]),
  cmcTokenMap: defineTable({
    symbol: v.string(),
    cmcId: v.optional(v.number()),
    iconUrl: v.optional(v.string()),
    name: v.string(),
    slug: v.string(),
    updatedAt: v.optional(v.number()),
  }).index("by_symbol", ["symbol"]),
  balances: defineTable({
    integrationId: v.id("integrations"),
    asset: v.string(),
    name: v.string(),
    free: v.string(),
    locked: v.string(),
    freeze: v.string(),
    withdrawing: v.string(),
    totalPosition: v.string(),
    btcValuation: v.string(),
    depositAddress: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_integration", ["integrationId"])
    .index("by_integration_asset", ["integrationId", "asset"]),
  binanceDepositAddresses: defineTable({
    coin: v.string(),
    address: v.string(),
    network: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_coin", ["coin"]),
  /**
   * Taux de change EUR/USD quotidien, source BCE.
   *
   * Le produit calcule en dollars mais la déclaration française se fait en
   * euros, au cours du jour de chaque opération. Un taux figé décalerait la
   * plus-value déclarée de la variation annuelle de l'euro.
   */
  fxRateHistory: defineTable({
    dayUtc: v.number(),
    /** Euros par dollar. */
    eurPerUsd: v.number(),
    source: v.union(v.literal("ecb"), v.literal("manual")),
    updatedAt: v.number(),
  }).index("by_day", ["dayUtc"]),
  tokenPriceHistory: defineTable({
    symbol: v.string(),
    dayUtc: v.number(),
    closeUsd: v.number(),
    source: v.union(v.literal("binance"), v.literal("kucoin"), v.literal("coingecko"), v.literal("manual")),
    updatedAt: v.number(),
  }).index("by_symbol_day", ["symbol", "dayUtc"]),
  /**
   * Valeur et performance quotidiennes, calculées par `lib/portfolio-history`
   * depuis le grand livre. Une série par périmètre : le portefeuille entier
   * (`scope` = "all") et chaque compte (`scope` = identifiant du compte).
   */
  portfolioSnapshots: defineTable({
    clerkId: v.string(),
    /** "all" ou l'identifiant d'un compte. Absent sur l'ancien format. */
    scope: v.optional(v.string()),
    dayUtc: v.number(),
    valueUsd: v.number(),
    /** Apports nets cumulés (flux externes), en dollars. */
    netInvestedUsd: v.number(),
    /** Apports (+) et retraits (−) externes du jour. */
    flowUsd: v.optional(v.number()),
    /** Rendement pondéré par le temps cumulé, en %. */
    profitPercent: v.number(),
    btcPercent: v.number(),
    /** Champs de l'ancien moteur, plus écrits. */
    costBasisUsd: v.optional(v.number()),
    realizedPnlUsd: v.optional(v.number()),
    computedAt: v.number(),
  }).index("by_user_scope_day", ["clerkId", "scope", "dayUtc"]),
  /**
   * Positions du portefeuille entier au dernier recalcul, tirées du même
   * déroulé que la performance : le dashboard affiche ainsi des prix de
   * revient et des résultats cohérents avec la courbe.
   */
  portfolioPositions: defineTable({
    clerkId: v.string(),
    asset: v.string(),
    /** Quantité selon le grand livre (hors soldes publiés par les plateformes). */
    quantity: v.number(),
    /** Prix de revient de la quantité détenue, en dollars. */
    costUsd: v.number(),
    /** Résultat réalisé cumulé, en dollars. */
    realizedUsd: v.number(),
    /** Prix de revient des quantités cédées depuis le début, en dollars. */
    disposedCostUsd: v.optional(v.number()),
    /**
     * Les mêmes, en euros : chaque opération au change de son jour. Un achat
     * payé 30 € coûte 30 €, pas des dollars reconvertis au change du jour.
     */
    costEur: v.optional(v.number()),
    realizedEur: v.optional(v.number()),
    computedAt: v.number(),
    /**
     * Position d'un seul compte (quantité, coût et réalisé de ce compte).
     * Absent sur une ligne du portefeuille entier.
     */
    account: v.optional(v.string()),
  }).index("by_user", ["clerkId"]),
  /**
   * Rapport fiscal enregistré par le recalcul du portefeuille (JSON de
   * `TaxReportResult`) : la requête lit ce document au lieu de tout
   * l'historique.
   */
  taxReports: defineTable({
    clerkId: v.string(),
    report: v.string(),
    computedAt: v.number(),
  }).index("by_user", ["clerkId"]),
  /**
   * Indice Fear & Greed (alternative.me), un document par année : l'historique
   * entier se lit en une dizaine de documents plutôt qu'en milliers de lignes.
   */
  fearGreedYears: defineTable({
    year: v.number(),
    points: v.array(v.object({ dayUtc: v.number(), value: v.number() })),
    updatedAt: v.number(),
  }).index("by_year", ["year"]),
  /**
   * Achats et ventes contre monnaie, cumulés par jour, tirés du même déroulé
   * que les séries de performance. Un document par utilisateur.
   */
  tradeFlows: defineTable({
    clerkId: v.string(),
    days: v.array(v.object({ dayUtc: v.number(), boughtUsd: v.number(), soldUsd: v.number() })),
    computedAt: v.number(),
  }).index("by_user", ["clerkId"]),
  portfolioSnapshotState: defineTable({
    clerkId: v.string(),
    earliestEventDay: v.optional(v.number()),
    lastComputedDay: v.optional(v.number()),
    lastTradeAt: v.optional(v.number()),
    /** Empreinte des données : nombre d'opérations et dernière date. */
    fingerprint: v.optional(v.string()),
    /** Version du moteur de calcul : un changement force la reconstruction. */
    engineVersion: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_user", ["clerkId"]),
  /**
   * Clés d'API des fournisseurs de données de chaîne (Helius, Etherscan…),
   * apportées par chaque utilisateur : la lecture de ses wallets consomme
   * son crédit, jamais celui de l'hébergeur. Liste dans `lib/data-providers.ts`.
   */
  /**
   * Accès de Claude (serveur MCP) d'un utilisateur : interrupteur et
   * compteur de débit. Absent = accès ouvert, jamais encore utilisé.
   */
  mcpAccess: defineTable({
    clerkId: v.string(),
    /** Coupé depuis les réglages : chaque requête de Claude est refusée. */
    disabled: v.boolean(),
    /** Début de la fenêtre d'une minute du compteur de débit. */
    rateWindowStart: v.number(),
    rateCount: v.number(),
    lastUsedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_user", ["clerkId"]),
  /**
   * Journal des appels d'outils de Claude : quel outil, combien d'éléments
   * renvoyés, d'où — jamais le contenu. Conservé 90 jours.
   */
  mcpAuditLog: defineTable({
    clerkId: v.string(),
    tool: v.string(),
    rowCount: v.number(),
    ip: v.optional(v.string()),
    /** Client OAuth (application Claude) à l'origine de l'appel. */
    clientId: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_user_created", ["clerkId", "createdAt"]),
  dataProviderKeys: defineTable({
    clerkUserId: v.string(),
    provider: v.string(),
    /** Chiffrée au repos ; ne ressort jamais de la base en clair. */
    encryptedKey: v.string(),
    /** Derniers caractères, pour reconnaître la clé en place. */
    hint: v.string(),
    updatedAt: v.number(),
  }).index("by_user_provider", ["clerkUserId", "provider"]),
  /**
   * Retours « bug ou idée » du tableau de bord, recopiés en issue GitHub.
   * L'issue manque si GitHub n'est pas configuré ou a refusé.
   */
  /**
   * Pointages manuels : ce que l'utilisateur dit d'une opération que le
   * calcul ne sait pas expliquer (achat ailleurs, airdrop, transfert entre
   * ses comptes…). Une ligne par opération pointée.
   */
  flowJustifications: defineTable({
    clerkId: v.string(),
    operationId: v.string(),
    direction: v.union(v.literal("in"), v.literal("out")),
    category: v.string(),
    costEur: v.optional(v.number()),
    linkedOperationId: v.optional(v.string()),
    note: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["clerkId"])
    .index("by_user_operation", ["clerkId", "operationId"]),
  feedback: defineTable({
    clerkId: v.string(),
    kind: v.union(v.literal("bug"), v.literal("idee")),
    title: v.string(),
    body: v.string(),
    page: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    issueNumber: v.optional(v.number()),
    issueUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_user_created", ["clerkId", "createdAt"]),
});
