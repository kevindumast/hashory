/**
 * Lecture de l'API TaoStats (Bittensor).
 *
 * L'ancienne adresse `/api/transfer/v1` a été retirée : elle répond 410. La
 * nouvelle, `/v1/transfers`, rend les mêmes virements, mais `from` et `to` y
 * sont de simples adresses SS58 au lieu d'objets `{ ss58, hex }`.
 */

export const TAOSTATS_TRANSFERS_URL = "https://api.taostats.io/v1/transfers";
/** Maximum accepté par l'API. */
export const TAOSTATS_PAGE_SIZE = 200;

const RAO_PER_TAO = 1_000_000_000;

export interface TaoTransfer {
  id: string;
  from: string;
  to: string;
  block_number: number;
  timestamp: string;
  amount: string;
  fee: string;
  transaction_hash: string;
  extrinsic_id: string;
}

export interface TaoTransferResponse {
  data: TaoTransfer[];
  pagination: { next_page: number | null };
}

export interface TaoDeposit {
  depositId: string;
  coin: string;
  amount: number;
  network: string;
  status: string;
  insertTime: number;
  txId: string;
}

export interface TaoWithdrawal {
  withdrawId: string;
  coin: string;
  amount: number;
  network: string;
  status: string;
  applyTime: number;
  txId: string;
  fee: number;
}

/** Page de virements postérieurs au dernier bloc déjà lu. */
export function taoTransfersUrl(address: string, lastBlockNumber: number, page: number): string {
  const params = new URLSearchParams({
    address,
    page: String(page),
    limit: String(TAOSTATS_PAGE_SIZE),
  });
  if (lastBlockNumber > 0) params.set("block_start", String(lastBlockNumber + 1));
  return `${TAOSTATS_TRANSFERS_URL}?${params}`;
}

function toTao(rao: string): number {
  return Number(BigInt(rao)) / RAO_PER_TAO;
}

/**
 * Répartit les virements en dépôts et retraits, vus du wallet.
 *
 * Les frais portent sur l'extrinsic entier : un envoi groupé répète le même
 * montant sur chaque virement. `chargedExtrinsics`, partagé entre les pages,
 * permet de ne les compter qu'une fois.
 */
export function parseTaoTransfers(
  transfers: TaoTransfer[],
  walletAddress: string,
  chargedExtrinsics: Set<string>
): { deposits: TaoDeposit[]; withdrawals: TaoWithdrawal[] } {
  const deposits: TaoDeposit[] = [];
  const withdrawals: TaoWithdrawal[] = [];

  for (const transfer of transfers) {
    // Un envoi à soi-même ne change pas le solde.
    if (transfer.from === transfer.to) continue;

    const common = {
      coin: "TAO",
      amount: toTao(transfer.amount),
      network: "tao",
      status: "CONFIRMED",
      txId: transfer.transaction_hash,
    };
    const time = new Date(transfer.timestamp).getTime();

    if (transfer.to === walletAddress) {
      deposits.push({ depositId: `${transfer.id}-in`, insertTime: time, ...common });
    } else if (transfer.from === walletAddress) {
      const alreadyCharged = chargedExtrinsics.has(transfer.extrinsic_id);
      chargedExtrinsics.add(transfer.extrinsic_id);
      withdrawals.push({
        withdrawId: `${transfer.id}-out`,
        applyTime: time,
        fee: alreadyCharged ? 0 : toTao(transfer.fee),
        ...common,
      });
    }
  }

  return { deposits, withdrawals };
}
