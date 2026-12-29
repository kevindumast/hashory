import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseTaoTransfers, taoTransfersUrl, type TaoTransfer } from "./taostats";

const WALLET = "5FqBL928choLPmeFz5UVAvonBD5k7K2mZSXVC9RkFzLxoy2s";
const OTHER = "5HmArgNJrnzR1QuMJGNXEE1bTixsEAtucnhoN6inzRfB1cmS";

function transfer(over: Partial<TaoTransfer>): TaoTransfer {
  return {
    id: "finney-5011620-0017",
    from: OTHER,
    to: WALLET,
    block_number: 5011620,
    timestamp: "2025-03-01T10:30:00.000Z",
    amount: "1500000000",
    fee: "124000",
    transaction_hash: "0xabc",
    extrinsic_id: "5011620-0008",
    ...over,
  };
}

describe("taoTransfersUrl", () => {
  it("vise l'API v1 et ne demande que les blocs nouveaux", () => {
    const url = new URL(taoTransfersUrl(WALLET, 5011620, 2));
    assert.equal(url.origin + url.pathname, "https://api.taostats.io/v1/transfers");
    assert.equal(url.searchParams.get("address"), WALLET);
    assert.equal(url.searchParams.get("block_start"), "5011621");
    assert.equal(url.searchParams.get("page"), "2");
  });

  it("lit tout l'historique à la première synchronisation", () => {
    assert.equal(new URL(taoTransfersUrl(WALLET, 0, 1)).searchParams.has("block_start"), false);
  });
});

describe("parseTaoTransfers", () => {
  it("lit un virement reçu, en gardant l'identifiant d'origine", () => {
    const { deposits, withdrawals } = parseTaoTransfers([transfer({})], WALLET, new Set());
    assert.equal(withdrawals.length, 0);
    assert.deepEqual(deposits, [
      {
        depositId: "finney-5011620-0017-in",
        coin: "TAO",
        amount: 1.5,
        network: "tao",
        status: "CONFIRMED",
        insertTime: Date.UTC(2025, 2, 1, 10, 30),
        txId: "0xabc",
      },
    ]);
  });

  it("ne compte qu'une fois les frais d'un envoi groupé, même à cheval sur deux pages", () => {
    const charged = new Set<string>();
    const out = { from: WALLET, to: OTHER };
    const first = parseTaoTransfers([transfer(out)], WALLET, charged);
    const second = parseTaoTransfers([transfer({ ...out, id: "finney-5011620-0018" })], WALLET, charged);
    assert.equal(first.withdrawals[0].fee, 0.000124);
    assert.equal(second.withdrawals[0].fee, 0);
    assert.equal(second.withdrawals[0].amount, 1.5);
  });

  it("ignore un envoi à soi-même", () => {
    const result = parseTaoTransfers([transfer({ from: WALLET })], WALLET, new Set());
    assert.deepEqual(result, { deposits: [], withdrawals: [] });
  });
});
