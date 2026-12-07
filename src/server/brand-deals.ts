/**
 * Seam for a future Google Sheets import of brand-deal payouts.
 * Not wired to the network. Agents and the Money page use the payout endpoints instead.
 */
export type BrandDeal = {
  title: string
  amountCents: number
  date: string
}

export interface BrandDealSource {
  listBrandDeals(): Promise<BrandDeal[]>
}

export const googleSheetsBrandDeals: BrandDealSource = {
  async listBrandDeals() {
    throw new Error('Google Sheets brand-deal import is not implemented.')
  },
}
