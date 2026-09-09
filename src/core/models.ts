export type AccountType = 'cold_storage' | 'hardware' | 'exchange' | 'hot_wallet' | 'cash';
export type TransactionType = 'buy' | 'sell' | 'transfer' | 'initial_balance';
export type PrivacyMode = 'standard' | 'targeted' | 'offline';
export type SupportedChain = 'bitcoin' | 'ethereum' | 'base' | 'cosmos' | 'sui' | 'cardano';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  color?: string;
  notes?: string;
  createdAt: string;
  address?: string;
  chain?: SupportedChain;
  lastSyncedAt?: string;
}

export interface KnownAsset {
  id: string;
  symbol: string;
  name: string;
  coingeckoId: string;
  iconUrl?: string;
  network?: string;
}

export interface CustomAssetMeta {
  id: string;
  symbol: string;
  name: string;
  iconUrl?: string;
  coingeckoId?: string;
  network?: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  accountId: string;        // Source account or holding account
  toAccountId?: string;      // Target account if type === 'transfer'
  assetId: string;          // e.g. "bitcoin", "ethereum", "usd"
  network?: string;         // e.g. "Base", "Ethereum", "Solana", "Arbitrum"
  quantity: string;         // Decimal string e.g. "0.50000000"
  unitPrice: string;        // Decimal string in quote currency e.g. "58200.00"
  quoteCurrency: string;    // e.g. "USD", "EUR"
  feeAmount: string;        // Decimal string e.g. "5.00"
  feeAssetId: string;       // e.g. "USD" or assetId
  occurredAt: string;       // ISO 8601 string
  notes?: string;
}

export type AppTheme = 'system' | 'dark' | 'light';

export interface UserSettings {
  currency: 'USD' | 'EUR' | 'GBP';
  privacyMode: PrivacyMode;
  autoLockMinutes: number;
  theme: AppTheme;
  hideZeroBalances: boolean;
}

export interface DecryptedVault {
  revision: number;
  settings: UserSettings;
  accounts: Account[];
  transactions: Transaction[];
  manualPrices: Record<string, string>; // assetId -> unitPrice string
  customAssets?: Record<string, CustomAssetMeta>; // assetId -> metadata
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
  iconUrl?: string;
  network?: string;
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
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', coingeckoId: 'bitcoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/1/thumb/bitcoin.png' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', network: 'Ethereum', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/coins/images/279/thumb/ethereum.png' },
  { id: 'ethereum-base', symbol: 'ETH', name: 'Ethereum (Base)', network: 'Base', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  { id: 'solana', symbol: 'SOL', name: 'Solana', network: 'Solana', coingeckoId: 'solana', iconUrl: 'https://coin-images.coingecko.com/coins/images/4128/thumb/solana.png' },
  { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin', network: 'Ethereum', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/coins/images/6319/thumb/usdc.png' },
  { id: 'usd-coin-base', symbol: 'USDC', name: 'USD Coin (Base)', network: 'Base', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  { id: 'tether', symbol: 'USDT', name: 'Tether', coingeckoId: 'tether', iconUrl: 'https://coin-images.coingecko.com/coins/images/325/thumb/Tether.png' },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB', coingeckoId: 'binancecoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/825/thumb/bnb-icon2_2x.png' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP', coingeckoId: 'ripple', iconUrl: 'https://coin-images.coingecko.com/coins/images/44/thumb/xrp-symbol-white-128.png' },
  { id: 'cardano', symbol: 'ADA', name: 'Cardano', coingeckoId: 'cardano', iconUrl: 'https://coin-images.coingecko.com/coins/images/975/thumb/cardano.png' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', coingeckoId: 'dogecoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/5/thumb/dogecoin.png' },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', coingeckoId: 'avalanche-2', iconUrl: 'https://coin-images.coingecko.com/coins/images/12559/thumb/Avalanche_Circle_RedWhite_Trans.png' },
  { id: 'chainlink', symbol: 'LINK', name: 'Chainlink', coingeckoId: 'chainlink', iconUrl: 'https://coin-images.coingecko.com/coins/images/877/thumb/chainlink-new-logo.png' },
  { id: 'polkadot', symbol: 'DOT', name: 'Polkadot', coingeckoId: 'polkadot', iconUrl: 'https://coin-images.coingecko.com/coins/images/12171/thumb/polkadot.png' },
  { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos', coingeckoId: 'cosmos', iconUrl: 'https://coin-images.coingecko.com/coins/images/1481/thumb/cosmos_hub.png' },
  { id: 'sui', symbol: 'SUI', name: 'Sui', coingeckoId: 'sui', iconUrl: 'https://coin-images.coingecko.com/coins/images/26375/thumb/sui-ocean-square.png' },
  { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', coingeckoId: 'venice-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png' },
  { id: 'diem', symbol: 'DIEM', name: 'Diem', coingeckoId: 'diem', iconUrl: 'https://coin-images.coingecko.com/coins/images/68436/thumb/DIEM_SeaMid_-_200px.png' },
];

// Map popular ticker symbols or legacy asset IDs to canonical CoinGecko IDs and metadata
export const COMMON_ASSET_ALIASES: Record<string, CustomAssetMeta> = {
  'base-eth': { id: 'ethereum-base', symbol: 'ETH', name: 'Ethereum (Base)', network: 'Base', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  'eth-base': { id: 'ethereum-base', symbol: 'ETH', name: 'Ethereum (Base)', network: 'Base', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  'ethereum-base': { id: 'ethereum-base', symbol: 'ETH', name: 'Ethereum (Base)', network: 'Base', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  'base-usdc': { id: 'usd-coin-base', symbol: 'USDC', name: 'USD Coin (Base)', network: 'Base', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  'usdc-base': { id: 'usd-coin-base', symbol: 'USDC', name: 'USD Coin (Base)', network: 'Base', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  'usd-coin-base': { id: 'usd-coin-base', symbol: 'USDC', name: 'USD Coin (Base)', network: 'Base', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/asset_platforms/images/131/thumb/base.png' },
  weth: { id: 'weth-base', symbol: 'WETH', name: 'Wrapped Ether', network: 'Base', coingeckoId: 'weth', iconUrl: 'https://coin-images.coingecko.com/coins/images/2518/thumb/weth.png' },
  'weth-base': { id: 'weth-base', symbol: 'WETH', name: 'Wrapped Ether', network: 'Base', coingeckoId: 'weth', iconUrl: 'https://coin-images.coingecko.com/coins/images/2518/thumb/weth.png' },
  cbbtc: { id: 'cbbtc-base', symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', network: 'Base', coingeckoId: 'coinbase-wrapped-btc', iconUrl: 'https://coin-images.coingecko.com/coins/images/39934/thumb/cbbtc.webp' },
  'cbbtc-base': { id: 'cbbtc-base', symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', network: 'Base', coingeckoId: 'coinbase-wrapped-btc', iconUrl: 'https://coin-images.coingecko.com/coins/images/39934/thumb/cbbtc.webp' },
  cbeth: { id: 'cbeth-base', symbol: 'cbETH', name: 'Coinbase Wrapped Staked ETH', network: 'Base', coingeckoId: 'coinbase-wrapped-staked-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/27008/thumb/cbeth.png' },
  'cbeth-base': { id: 'cbeth-base', symbol: 'cbETH', name: 'Coinbase Wrapped Staked ETH', network: 'Base', coingeckoId: 'coinbase-wrapped-staked-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/27008/thumb/cbeth.png' },
  wsteth: { id: 'wsteth-base', symbol: 'wstETH', name: 'Lido Wrapped Staked ETH', network: 'Base', coingeckoId: 'wrapped-steth', iconUrl: 'https://coin-images.coingecko.com/coins/images/18834/thumb/wstETH.png' },
  'wsteth-base': { id: 'wsteth-base', symbol: 'wstETH', name: 'Lido Wrapped Staked ETH', network: 'Base', coingeckoId: 'wrapped-steth', iconUrl: 'https://coin-images.coingecko.com/coins/images/18834/thumb/wstETH.png' },
  reth: { id: 'reth-base', symbol: 'rETH', name: 'Rocket Pool ETH', network: 'Base', coingeckoId: 'rocket-pool-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/20764/thumb/reth.png' },
  'reth-base': { id: 'reth-base', symbol: 'rETH', name: 'Rocket Pool ETH', network: 'Base', coingeckoId: 'rocket-pool-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/20764/thumb/reth.png' },
  weeth: { id: 'weeth-base', symbol: 'weETH', name: 'Wrapped eETH', network: 'Base', coingeckoId: 'wrapped-eeth', iconUrl: 'https://coin-images.coingecko.com/coins/images/33934/thumb/weETH.png' },
  'weeth-base': { id: 'weeth-base', symbol: 'weETH', name: 'Wrapped eETH', network: 'Base', coingeckoId: 'wrapped-eeth', iconUrl: 'https://coin-images.coingecko.com/coins/images/33934/thumb/weETH.png' },
  ezeth: { id: 'ezeth-base', symbol: 'ezETH', name: 'Renzo Restaked ETH', network: 'Base', coingeckoId: 'renzo-restaked-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/34685/thumb/ezETH.png' },
  'ezeth-base': { id: 'ezeth-base', symbol: 'ezETH', name: 'Renzo Restaked ETH', network: 'Base', coingeckoId: 'renzo-restaked-eth', iconUrl: 'https://coin-images.coingecko.com/coins/images/34685/thumb/ezETH.png' },
  usdbc: { id: 'usdbc-base', symbol: 'USDbC', name: 'Bridged USD Coin (Base)', network: 'Base', coingeckoId: 'bridged-usd-coin-base', iconUrl: 'https://coin-images.coingecko.com/coins/images/6319/thumb/usdc.png' },
  'usdbc-base': { id: 'usdbc-base', symbol: 'USDbC', name: 'Bridged USD Coin (Base)', network: 'Base', coingeckoId: 'bridged-usd-coin-base', iconUrl: 'https://coin-images.coingecko.com/coins/images/6319/thumb/usdc.png' },
  aero: { id: 'aero', symbol: 'AERO', name: 'Aerodrome Finance', network: 'Base', coingeckoId: 'aerodrome-finance', iconUrl: 'https://coin-images.coingecko.com/coins/images/31745/thumb/aerodrome.png' },
  'aerodrome-finance': { id: 'aero', symbol: 'AERO', name: 'Aerodrome Finance', network: 'Base', coingeckoId: 'aerodrome-finance', iconUrl: 'https://coin-images.coingecko.com/coins/images/31745/thumb/aerodrome.png' },
  degen: { id: 'degen-base', symbol: 'DEGEN', name: 'Degen (Base)', network: 'Base', coingeckoId: 'degen-base', iconUrl: 'https://coin-images.coingecko.com/coins/images/34515/thumb/android-chrome-512x512.png' },
  'degen-base': { id: 'degen-base', symbol: 'DEGEN', name: 'Degen (Base)', network: 'Base', coingeckoId: 'degen-base', iconUrl: 'https://coin-images.coingecko.com/coins/images/34515/thumb/android-chrome-512x512.png' },
  brett: { id: 'brett', symbol: 'BRETT', name: 'Based Brett', network: 'Base', coingeckoId: 'based-brett', iconUrl: 'https://coin-images.coingecko.com/coins/images/35529/thumb/BRETT_LOGO_200x200.png' },
  'based-brett': { id: 'brett', symbol: 'BRETT', name: 'Based Brett', network: 'Base', coingeckoId: 'based-brett', iconUrl: 'https://coin-images.coingecko.com/coins/images/35529/thumb/BRETT_LOGO_200x200.png' },
  toshi: { id: 'toshi', symbol: 'TOSHI', name: 'Toshi', network: 'Base', coingeckoId: 'toshi', iconUrl: 'https://coin-images.coingecko.com/coins/images/31227/thumb/toshi.png' },
  virtual: { id: 'virtual', symbol: 'VIRTUAL', name: 'Virtuals Protocol', network: 'Base', coingeckoId: 'virtual-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/33457/thumb/virtual.png' },
  'virtual-protocol': { id: 'virtual', symbol: 'VIRTUAL', name: 'Virtuals Protocol', network: 'Base', coingeckoId: 'virtual-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/33457/thumb/virtual.png' },
  dai: { id: 'dai', symbol: 'DAI', name: 'Dai Stablecoin', network: 'Base', coingeckoId: 'dai', iconUrl: 'https://coin-images.coingecko.com/coins/images/9956/thumb/Badge_Dai.png' },
  eurc: { id: 'eurc-base', symbol: 'EURC', name: 'Euro Coin (Base)', network: 'Base', coingeckoId: 'euro-coin', iconUrl: 'https://coin-images.coingecko.com/coins/images/26045/thumb/EURC.png' },
  'eurc-base': { id: 'eurc-base', symbol: 'EURC', name: 'Euro Coin (Base)', network: 'Base', coingeckoId: 'euro-coin', iconUrl: 'https://coin-images.coingecko.com/coins/images/26045/thumb/EURC.png' },
  well: { id: 'well', symbol: 'WELL', name: 'Moonwell', network: 'Base', coingeckoId: 'moonwell', iconUrl: 'https://coin-images.coingecko.com/coins/images/26105/thumb/WELL.png' },
  seam: { id: 'seam', symbol: 'SEAM', name: 'Seamless Protocol', network: 'Base', coingeckoId: 'seamless-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/33534/thumb/seam.png' },
  extra: { id: 'extra', symbol: 'EXTRA', name: 'Extra Finance', network: 'Base', coingeckoId: 'extra-finance', iconUrl: 'https://coin-images.coingecko.com/coins/images/30248/thumb/extra.png' },
  moxie: { id: 'moxie', symbol: 'MOXIE', name: 'Moxie', network: 'Base', coingeckoId: 'moxie', iconUrl: 'https://coin-images.coingecko.com/coins/images/39474/thumb/moxie.png' },
  clanker: { id: 'clanker', symbol: 'CLANKER', name: 'Clanker', network: 'Base', coingeckoId: 'token-bot', iconUrl: 'https://coin-images.coingecko.com/coins/images/51441/thumb/clanker.png' },
  keycat: { id: 'keycat', symbol: 'KEYCAT', name: 'Keyboard Cat', network: 'Base', coingeckoId: 'keyboard-cat', iconUrl: 'https://coin-images.coingecko.com/coins/images/36528/thumb/keycat.png' },
  higher: { id: 'higher', symbol: 'HIGHER', name: 'Higher', network: 'Base', coingeckoId: 'higher', iconUrl: 'https://coin-images.coingecko.com/coins/images/36440/thumb/higher.png' },
  miggles: { id: 'miggles', symbol: 'MIGGLES', name: 'Mister Miggles', network: 'Base', coingeckoId: 'mr-miggles', iconUrl: 'https://coin-images.coingecko.com/coins/images/39276/thumb/miggles.png' },
  tybg: { id: 'tybg', symbol: 'TYBG', name: 'Base God', network: 'Base', coingeckoId: 'base-god', iconUrl: 'https://coin-images.coingecko.com/coins/images/34360/thumb/tybg.png' },
  tbtc: { id: 'tbtc', symbol: 'tBTC', name: 'tBTC v2', network: 'Base', coingeckoId: 'tbtc', iconUrl: 'https://coin-images.coingecko.com/coins/images/11224/thumb/tBTC.png' },
  atom: { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos', coingeckoId: 'cosmos', iconUrl: 'https://coin-images.coingecko.com/coins/images/1481/thumb/cosmos_hub.png' },
  cosmos: { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos', coingeckoId: 'cosmos', iconUrl: 'https://coin-images.coingecko.com/coins/images/1481/thumb/cosmos_hub.png' },
  vvv: { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', network: 'Base', coingeckoId: 'venice-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png' },
  'venice-token': { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', network: 'Base', coingeckoId: 'venice-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png' },
  venice: { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', network: 'Base', coingeckoId: 'venice-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png' },
  svvv: { id: 'venice-token', symbol: 'VVV', name: 'Venice Token', network: 'Base', coingeckoId: 'venice-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/54023/thumb/VVV_Token_Transparent.png' },
  sui: { id: 'sui', symbol: 'SUI', name: 'Sui', coingeckoId: 'sui', iconUrl: 'https://coin-images.coingecko.com/coins/images/26375/thumb/sui-ocean-square.png' },
  diem: { id: 'diem', symbol: 'DIEM', name: 'Diem', network: 'Base', coingeckoId: 'diem', iconUrl: 'https://coin-images.coingecko.com/coins/images/68436/thumb/DIEM_SeaMid_-_200px.png' },
  sdiem: { id: 'diem', symbol: 'DIEM', name: 'Diem', network: 'Base', coingeckoId: 'diem', iconUrl: 'https://coin-images.coingecko.com/coins/images/68436/thumb/DIEM_SeaMid_-_200px.png' },
  csdiem: { id: 'diem', symbol: 'DIEM', name: 'Diem', network: 'Base', coingeckoId: 'diem', iconUrl: 'https://coin-images.coingecko.com/coins/images/68436/thumb/DIEM_SeaMid_-_200px.png' },
  btc: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', coingeckoId: 'bitcoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/1/thumb/bitcoin.png' },
  bitcoin: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', coingeckoId: 'bitcoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/1/thumb/bitcoin.png' },
  eth: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/coins/images/279/thumb/ethereum.png' },
  ethereum: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', coingeckoId: 'ethereum', iconUrl: 'https://coin-images.coingecko.com/coins/images/279/thumb/ethereum.png' },
  sol: { id: 'solana', symbol: 'SOL', name: 'Solana', coingeckoId: 'solana', iconUrl: 'https://coin-images.coingecko.com/coins/images/4128/thumb/solana.png' },
  solana: { id: 'solana', symbol: 'SOL', name: 'Solana', coingeckoId: 'solana', iconUrl: 'https://coin-images.coingecko.com/coins/images/4128/thumb/solana.png' },
  bnb: { id: 'binancecoin', symbol: 'BNB', name: 'BNB', coingeckoId: 'binancecoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/825/thumb/bnb-icon2_2x.png' },
  binancecoin: { id: 'binancecoin', symbol: 'BNB', name: 'BNB', coingeckoId: 'binancecoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/825/thumb/bnb-icon2_2x.png' },
  xrp: { id: 'ripple', symbol: 'XRP', name: 'XRP', coingeckoId: 'ripple', iconUrl: 'https://coin-images.coingecko.com/coins/images/44/thumb/xrp-symbol-white-128.png' },
  ripple: { id: 'ripple', symbol: 'XRP', name: 'XRP', coingeckoId: 'ripple', iconUrl: 'https://coin-images.coingecko.com/coins/images/44/thumb/xrp-symbol-white-128.png' },
  ada: { id: 'cardano', symbol: 'ADA', name: 'Cardano', coingeckoId: 'cardano', iconUrl: 'https://coin-images.coingecko.com/coins/images/975/thumb/cardano.png' },
  cardano: { id: 'cardano', symbol: 'ADA', name: 'Cardano', coingeckoId: 'cardano', iconUrl: 'https://coin-images.coingecko.com/coins/images/975/thumb/cardano.png' },
  doge: { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', coingeckoId: 'dogecoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/5/thumb/dogecoin.png' },
  dogecoin: { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', coingeckoId: 'dogecoin', iconUrl: 'https://coin-images.coingecko.com/coins/images/5/thumb/dogecoin.png' },
  avax: { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', coingeckoId: 'avalanche-2', iconUrl: 'https://coin-images.coingecko.com/coins/images/12559/thumb/Avalanche_Circle_RedWhite_Trans.png' },
  'avalanche-2': { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', coingeckoId: 'avalanche-2', iconUrl: 'https://coin-images.coingecko.com/coins/images/12559/thumb/Avalanche_Circle_RedWhite_Trans.png' },
  link: { id: 'chainlink', symbol: 'LINK', name: 'Chainlink', coingeckoId: 'chainlink', iconUrl: 'https://coin-images.coingecko.com/coins/images/877/thumb/chainlink-new-logo.png' },
  chainlink: { id: 'chainlink', symbol: 'LINK', name: 'Chainlink', coingeckoId: 'chainlink', iconUrl: 'https://coin-images.coingecko.com/coins/images/877/thumb/chainlink-new-logo.png' },
  dot: { id: 'polkadot', symbol: 'DOT', name: 'Polkadot', coingeckoId: 'polkadot', iconUrl: 'https://coin-images.coingecko.com/coins/images/12171/thumb/polkadot.png' },
  polkadot: { id: 'polkadot', symbol: 'DOT', name: 'Polkadot', coingeckoId: 'polkadot', iconUrl: 'https://coin-images.coingecko.com/coins/images/12171/thumb/polkadot.png' },
  usdt: { id: 'tether', symbol: 'USDT', name: 'Tether', coingeckoId: 'tether', iconUrl: 'https://coin-images.coingecko.com/coins/images/325/thumb/Tether.png' },
  tether: { id: 'tether', symbol: 'USDT', name: 'Tether', coingeckoId: 'tether', iconUrl: 'https://coin-images.coingecko.com/coins/images/325/thumb/Tether.png' },
  usdc: { id: 'usd-coin', symbol: 'USDC', name: 'USDC', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/coins/images/6319/thumb/usdc.png' },
  'usd-coin': { id: 'usd-coin', symbol: 'USDC', name: 'USDC', coingeckoId: 'usd-coin', iconUrl: 'https://coin-images.coingecko.com/coins/images/6319/thumb/usdc.png' },
  pepe: { id: 'pepe', symbol: 'PEPE', name: 'Pepe', coingeckoId: 'pepe', iconUrl: 'https://coin-images.coingecko.com/coins/images/29850/thumb/pepe-token.jpeg' },
  xmr: { id: 'monero', symbol: 'XMR', name: 'Monero', coingeckoId: 'monero', iconUrl: 'https://coin-images.coingecko.com/coins/images/69/thumb/monero_logo.png' },
  monero: { id: 'monero', symbol: 'XMR', name: 'Monero', coingeckoId: 'monero', iconUrl: 'https://coin-images.coingecko.com/coins/images/69/thumb/monero_logo.png' },
  kas: { id: 'kaspa', symbol: 'KAS', name: 'Kaspa', coingeckoId: 'kaspa', iconUrl: 'https://coin-images.coingecko.com/coins/images/25751/thumb/kaspa-icon-exchanges.png' },
  kaspa: { id: 'kaspa', symbol: 'KAS', name: 'Kaspa', coingeckoId: 'kaspa', iconUrl: 'https://coin-images.coingecko.com/coins/images/25751/thumb/kaspa-icon-exchanges.png' },
  near: { id: 'near', symbol: 'NEAR', name: 'NEAR Protocol', coingeckoId: 'near', iconUrl: 'https://coin-images.coingecko.com/coins/images/10365/thumb/near.png' },
  tao: { id: 'bittensor', symbol: 'TAO', name: 'Bittensor', coingeckoId: 'bittensor', iconUrl: 'https://coin-images.coingecko.com/coins/images/29855/thumb/bittensor-tao.png' },
  apt: { id: 'aptos', symbol: 'APT', name: 'Aptos', coingeckoId: 'aptos', iconUrl: 'https://coin-images.coingecko.com/coins/images/26455/thumb/aptos_round.png' },
  arb: { id: 'arbitrum', symbol: 'ARB', name: 'Arbitrum', coingeckoId: 'arbitrum', iconUrl: 'https://coin-images.coingecko.com/coins/images/16547/thumb/arbitrum_logo.png' },
  op: { id: 'optimism', symbol: 'OP', name: 'Optimism', coingeckoId: 'optimism', iconUrl: 'https://coin-images.coingecko.com/coins/images/25244/thumb/Optimism.png' },
  ton: { id: 'the-open-network', symbol: 'TON', name: 'Toncoin', coingeckoId: 'the-open-network', iconUrl: 'https://coin-images.coingecko.com/coins/images/17980/thumb/ton_symbol.png' },
  // Popular Cardano Native Tokens
  snek: { id: 'snek', symbol: 'SNEK', name: 'Snek', network: 'Cardano', coingeckoId: 'snek', iconUrl: 'https://coin-images.coingecko.com/coins/images/30372/thumb/snek.png' },
  min: { id: 'minswap', symbol: 'MIN', name: 'Minswap', network: 'Cardano', coingeckoId: 'minswap', iconUrl: 'https://coin-images.coingecko.com/coins/images/24185/thumb/min.png' },
  minswap: { id: 'minswap', symbol: 'MIN', name: 'Minswap', network: 'Cardano', coingeckoId: 'minswap', iconUrl: 'https://coin-images.coingecko.com/coins/images/24185/thumb/min.png' },
  iag: { id: 'iagon', symbol: 'IAG', name: 'Iagon', network: 'Cardano', coingeckoId: 'iagon', iconUrl: 'https://coin-images.coingecko.com/coins/images/17231/thumb/iagon.png' },
  iagon: { id: 'iagon', symbol: 'IAG', name: 'Iagon', network: 'Cardano', coingeckoId: 'iagon', iconUrl: 'https://coin-images.coingecko.com/coins/images/17231/thumb/iagon.png' },
  wmt: { id: 'world-mobile-token', symbol: 'WMTX', name: 'World Mobile Token', network: 'Cardano', coingeckoId: 'world-mobile-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/18318/thumb/WMTX_Icon_Round_Navy-200.png' },
  wmtx: { id: 'world-mobile-token', symbol: 'WMTX', name: 'World Mobile Token', network: 'Cardano', coingeckoId: 'world-mobile-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/18318/thumb/WMTX_Icon_Round_Navy-200.png' },
  djed: { id: 'djed', symbol: 'DJED', name: 'Djed', network: 'Cardano', coingeckoId: 'djed', iconUrl: 'https://coin-images.coingecko.com/coins/images/28830/thumb/djed.png' },
  indy: { id: 'indigoprotocol', symbol: 'INDY', name: 'Indigo Protocol', network: 'Cardano', coingeckoId: 'indigo-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/28308/thumb/INDY_logo_mark_300x300.png' },
  indigoprotocol: { id: 'indigoprotocol', symbol: 'INDY', name: 'Indigo Protocol', network: 'Cardano', coingeckoId: 'indigo-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/28308/thumb/INDY_logo_mark_300x300.png' },
  'indigo-protocol': { id: 'indigoprotocol', symbol: 'INDY', name: 'Indigo Protocol', network: 'Cardano', coingeckoId: 'indigo-protocol', iconUrl: 'https://coin-images.coingecko.com/coins/images/28308/thumb/INDY_logo_mark_300x300.png' },
  lenfi: { id: 'lenfi', symbol: 'LENFI', name: 'Lenfi', network: 'Cardano', coingeckoId: 'lenfi', iconUrl: 'https://coin-images.coingecko.com/coins/images/33580/thumb/lenfi.png' },
  night: { id: 'midnight-night', symbol: 'NIGHT', name: 'Midnight', network: 'Cardano', coingeckoId: 'midnight-3', iconUrl: 'https://coin-images.coingecko.com/coins/images/71015/thumb/midnight.png' },
  'midnight-night': { id: 'midnight-night', symbol: 'NIGHT', name: 'Midnight', network: 'Cardano', coingeckoId: 'midnight-3', iconUrl: 'https://coin-images.coingecko.com/coins/images/71015/thumb/midnight.png' },
  midnight: { id: 'midnight-night', symbol: 'NIGHT', name: 'Midnight', network: 'Cardano', coingeckoId: 'midnight-3', iconUrl: 'https://coin-images.coingecko.com/coins/images/71015/thumb/midnight.png' },
  'midnight-3': { id: 'midnight-night', symbol: 'NIGHT', name: 'Midnight', network: 'Cardano', coingeckoId: 'midnight-3', iconUrl: 'https://coin-images.coingecko.com/coins/images/71015/thumb/midnight.png' },
  '0691b2fecca1ac4f53cb6dfb00b7013e561d1f34403b957cbb5af1fa': { id: 'midnight-night', symbol: 'NIGHT', name: 'Midnight', network: 'Cardano', coingeckoId: 'midnight-3', iconUrl: 'https://coin-images.coingecko.com/coins/images/71015/thumb/midnight.png' },
  hosky: { id: 'hosky', symbol: 'HOSKY', name: 'Hosky Token', network: 'Cardano', coingeckoId: 'hosky-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/21034/thumb/hosky.png' },
  'hosky-token': { id: 'hosky', symbol: 'HOSKY', name: 'Hosky Token', network: 'Cardano', coingeckoId: 'hosky-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/21034/thumb/hosky.png' },
  copi: { id: 'copi', symbol: 'COPI', name: 'Cornucopias', network: 'Cardano', coingeckoId: 'cornucopias', iconUrl: 'https://coin-images.coingecko.com/coins/images/22194/thumb/copi.png' },
  cornucopias: { id: 'copi', symbol: 'COPI', name: 'Cornucopias', network: 'Cardano', coingeckoId: 'cornucopias', iconUrl: 'https://coin-images.coingecko.com/coins/images/22194/thumb/copi.png' },
  'world-mobile-token': { id: 'world-mobile-token', symbol: 'WMTX', name: 'World Mobile Token', network: 'Cardano', coingeckoId: 'world-mobile-token', iconUrl: 'https://coin-images.coingecko.com/coins/images/18318/thumb/WMTX_Icon_Round_Navy-200.png' },
};
