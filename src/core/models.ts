export type AccountType = 'cold_storage' | 'hardware' | 'exchange' | 'hot_wallet' | 'cash';
export type TransactionType = 'buy' | 'sell' | 'transfer' | 'initial_balance';
export type PrivacyMode = 'standard' | 'targeted' | 'offline';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  color?: string;
  notes?: string;
  createdAt: string;
}

export interface KnownAsset {
  id: string;
  symbol: string;
  name: string;
  coingeckoId: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  accountId: string;        // Source account or holding account
  toAccountId?: string;      // Target account if type === 'transfer'
  assetId: string;          // e.g. "bitcoin", "ethereum", "usd"
  quantity: string;         // Decimal string e.g. "0.50000000"
  unitPrice: string;        // Decimal string in quote currency e.g. "58200.00"
  quoteCurrency: string;    // e.g. "USD", "EUR"
  feeAmount: string;        // Decimal string e.g. "5.00"
  feeAssetId: string;       // e.g. "USD" or assetId
  occurredAt: string;       // ISO 8601 string
  notes?: string;
}

export interface UserSettings {
  currency: 'USD' | 'EUR' | 'GBP';
  privacyMode: PrivacyMode;
  autoLockMinutes: number;
  theme: 'dark';
  hideZeroBalances: boolean;
}

export interface DecryptedVault {
  revision: number;
  settings: UserSettings;
  accounts: Account[];
  transactions: Transaction[];
  manualPrices: Record<string, string>; // assetId -> unitPrice string
  lastSavedAt: string;
}

export interface VaultMetadata {
  id: 'config';
  formatVersion: number;
  vaultId: string;
  salt: string;       // Base64
  iterations: number;
  revision: number;
  licenseKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedVaultRecord {
  id: 'portfolio_payload';
  iv: string;         // Base64
  data: string;       // Base64 ciphertext
  revision: number;
  updatedAt: string;
}

export interface PriceRecord {
  price: string;
  change24h: string;
  lastUpdated: number;
  source: 'live' | 'cache' | 'manual';
}

export interface AssetHoldingBreakdown {
  accountId: string;
  accountName: string;
  quantity: string;
}

export interface AssetSummary {
  assetId: string;
  symbol: string;
  name: string;
  totalQuantity: string;
  currentPrice: string;
  totalValue: string;
  allocationPercentage: string;
  averageBuyPrice: string;
  totalCostBasis: string;
  unrealizedPnL: string;
  unrealizedPnLPercentage: string;
  change24h: string;
  change24hValue: string;
  accountsBreakdown: AssetHoldingBreakdown[];
}

export interface PortfolioSummary {
  totalValue: string;
  totalCostBasis: string;
  totalUnrealizedPnL: string;
  totalUnrealizedPnLPercentage: string;
  total24hChangeValue: string;
  total24hChangePercentage: string;
  assets: AssetSummary[];
}

export interface LicensePayload {
  version: number;
  product: 'vaultfolio';
  licenseId: string;
  plan: 'lifetime_pro';
  issuedAt: string;
  keyId: string;
}

export interface SignedLicense {
  payload: LicensePayload;
  signature: string; // Base64 ECDSA signature
}

export interface VaultBackupFile {
  format: 'vaultfolio';
  formatVersion: number;
  vaultId: string;
  revision: number;
  exportedAt: string;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string; // Base64
  };
  cipher: {
    name: 'AES-GCM';
    keyBits: 256;
    tagBits: 128;
    iv: string;   // Base64
  };
  ciphertext: string; // Base64
}

// Default list of top standard assets for privacy obfuscation batching
export const STANDARD_PRIVACY_ASSETS: KnownAsset[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', coingeckoId: 'bitcoin' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', coingeckoId: 'ethereum' },
  { id: 'solana', symbol: 'SOL', name: 'Solana', coingeckoId: 'solana' },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB', coingeckoId: 'binancecoin' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP', coingeckoId: 'ripple' },
  { id: 'cardano', symbol: 'ADA', name: 'Cardano', coingeckoId: 'cardano' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', coingeckoId: 'dogecoin' },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', coingeckoId: 'avalanche-2' },
  { id: 'chainlink', symbol: 'LINK', name: 'Chainlink', coingeckoId: 'chainlink' },
  { id: 'polkadot', symbol: 'DOT', name: 'Polkadot', coingeckoId: 'polkadot' },
  { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos', coingeckoId: 'cosmos' },
  { id: 'sui', symbol: 'SUI', name: 'Sui', coingeckoId: 'sui' },
  { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', coingeckoId: 'venice-token' },
  { id: 'diem', symbol: 'DIEM', name: 'Diem', coingeckoId: 'diem' },
];
