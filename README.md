# Vaultfolio

> **Confidential, Local-First, Zero-Knowledge Cryptocurrency Portfolio Manager**

- 🌐 **Live Application**: [https://vaultfolio-beta.vercel.app](https://vaultfolio-beta.vercel.app)
- 🐙 **GitHub Repository**: [https://github.com/AkakiSanadze/Vaultfolio](https://github.com/AkakiSanadze/Vaultfolio)

Vaultfolio is a high-security, 100% client-side crypto portfolio manager built with modern web standards. It requires no central backend or user accounts. All financial data, transactions, notes, and wallet accounts are encrypted directly in the browser's RAM using **Web Crypto API (PBKDF2 SHA-256 with 600,000 iterations & AES-GCM-256 with fresh IVs and Authenticated Additional Data)** before being persisted in IndexedDB.

---

## Key Features

- 🔐 **Zero-Knowledge by Architecture**: The server (or static host) only distributes static HTML/CSS/JS. Your master password, balances, transaction history, and wallet addresses never leave your machine in plaintext.
- 🛡️ **Cryptographic Specification**:
  - **KDF**: PBKDF2 with SHA-256, 16-byte random salt, 600,000 iterations.
  - **Cipher**: Non-extractable AES-GCM-256, random 12-byte IV generated on every save, 128-bit authentication tag.
  - **AAD (Authenticated Additional Data)**: Binds format version, vault ID, and revision sequence to prevent replay or ciphertext substitution attacks.
- 🌐 **Privacy-First Price Fetching**:
  - **Offline Mode**: Zero network requests; uses cached or manually entered prices.
  - **Standard Privacy (Default & Recommended)**: Queries a batch of top crypto assets alongside held assets so external price providers cannot deduce what coins you actually hold.
  - **Targeted Mode**: Queries only held assets for minimal data bandwidth.
  - Rate limiting (HTTP 429) backoff handling with 120-second in-memory caching.
- 🧮 **Precise Financial Accounting**:
  - Exact decimal arithmetic via `decimal.js` to avoid IEEE 754 floating-point errors on satoshis and micro-amounts.
  - FIFO (First-In, First-Out) lot matching for accurate cost basis, realized gains, and unrealized profit/loss.
  - Supports multiple storage accounts (Cold Storage, Hardware Wallets, Exchanges, Hot Wallets, Cash).
- 👁️ **Instant Privacy Mode**:
  - One-click privacy mask that replaces all sensitive figures in the DOM with `••••••` and applies subtle blurring.
- ⏳ **Auto-Lock & Multi-Tab Synchronization**:
  - Auto-locks after 15 minutes of inactivity (configurable).
  - Synchronizes lock events across all open browser tabs via `BroadcastChannel`.
  - Wipes CryptoKeys and decrypted state from memory upon locking.
- 💾 **Safe `.vault` Backup & Restore**:
  - Exports a complete `.vault` cryptographic file.
  - Safe restore engine verifies format bounds (iterations cap to prevent DoS) and performs in-memory trial decryption with statistics preview before writing to IndexedDB.
- 🔏 **Offline ECDSA Licensing**:
  - Serverless monetization engine verified offline using ECDSA P-256 digital signatures.
  - Core features (backup, restore, export, encryption) remain 100% free.

---

## Getting Started

### Prerequisites
- Node.js 18+ and npm

### Installation & Development
```bash
# Clone and enter directory
cd Vaultfolio

# Install dependencies
npm install

# Start Vite development server
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

### Running Automated Tests
```bash
npm run test
```

### Production Build
```bash
npm run build
```
The static bundle will be built in `dist/`. You can deploy this folder directly to **Cloudflare Pages**, **Vercel**, **GitHub Pages**, or host it locally.

### Generating Pro Licenses
To generate and sign a Lifetime Pro license token for a user:
```bash
npm run generate-license
```

---

## License
MIT License
