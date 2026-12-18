# Practice Registry: contract + one-page web app

A registry that stores the SHA-256 fingerprint of a file on the blockchain, and a one-page web app to use it.

**Live app:** (put your link here)  
**Network:** Sepolia testnet

## What the web app does (folder `docs/`)

1. **Wallet and network:** connect MetaMask, show the account, the network and whether the account is an approved issuer. If the wallet is on the wrong network the app warns and offers a "Switch to Sepolia" button.
2. **Issue a record (write):** choose a file, the app computes its SHA-256 hash in the browser and sends `issue(hash, cid)`. Optional IPFS: paste a CID or let the app upload the file to Pinata with your JWT.
3. **Verify by id + file (read):** enter a record id and choose a file. The app hashes the file and compares it with the hash stored on-chain (valid, not a match, revoked or not found). Works without a wallet.
4. **Last 10 events:** reads `RecordIssued`, `RecordRevoked`, `IssuerAdded` and `IssuerRemoved` from the chain.
5. **Pending and errors:** every action shows "waiting for wallet", "transaction sent, waiting to be mined", then success with the block and a transaction link. Errors are explained in words: wallet rejection, not an issuer, duplicate file, unknown id, wrong network, no wallet, not enough ETH.

No build step: plain HTML, CSS and JavaScript with `ethers` v6 (included as `docs/ethers.umd.min.js`).

## Contract: `contracts/PracticeRegistry.sol`

| Function | Who | Notes |
|---|---|---|
| `issue(bytes32 docHash, string cid)` | approved issuer | ids start at 1; errors `NotIssuer`, `EmptyHash`, `AlreadyIssued(id)` |
| `getRecord(id)` | anyone | error `RecordNotFound(id)` |
| `revoke(id)` | issuer of the record or owner | errors `NotAuthorised`, `AlreadyRevoked`, `RecordNotFound` |
| `addIssuer` / `removeIssuer` | owner | the deployer is the first issuer |

Run the contract tests with `npm install` then `npx hardhat test` (11 tests).

## Deploy the contract (Remix, no private key needed)

1. Open Remix, create `PracticeRegistry.sol`, paste the contract, compile with 0.8.24 or higher.
2. In **Deploy & Run**, choose **Injected Provider - MetaMask** and make sure MetaMask is on **Sepolia** with some test ETH.
3. Click **Deploy** and confirm in MetaMask.
4. Copy the **contract address**, and the **block number** of the deployment transaction (open it on sepolia.etherscan.io).

## Configure the app

Edit `docs/config.js`:

```js
CONTRACT_ADDRESS: "0xYourContractAddress",
DEPLOY_BLOCK: 1234567,      // block number of the deployment
```

## Try it on your computer

Run a small web server (MetaMask does not work reliably from `file://`):

```bash
npx serve docs
```

Open the address it prints (for example http://localhost:3000).

## Host it (pick one)

**GitHub Pages:** push the repo, then Settings > Pages > Source: *Deploy from a branch*, Branch: `main`, folder: `/docs`. The link is `https://<user>.github.io/<repo>/`.

**Netlify:** drag the `docs` folder onto https://app.netlify.com/drop.

**Vercel:** import the repository, set the *Root Directory* to `docs`.

## Security notes

- Only the file hash goes on-chain, not the file.
- The Pinata JWT is typed into the page, kept in memory only, and never stored. Use a limited key.
- Never commit `.env`. It is in `.gitignore`.
