// Step 1: creates a throwaway deploy wallet and saves its key in .env (never printed).
// Usage:  node scripts/make-wallet.js 0xYourMetaMaskAddress
const fs = require("fs");
const path = require("path");
const { Wallet, isAddress } = require("ethers");

const issuer = process.argv[2];
if (!issuer || !isAddress(issuer)) {
  console.log("Give your MetaMask address, for example:");
  console.log("  node scripts/make-wallet.js 0x68544d81d3835b9fB38e10207a83444abC113ba2");
  process.exit(1);
}

const envPath = path.join(__dirname, "..", ".env");
let key = null;
if (fs.existsSync(envPath)) {
  const m = fs.readFileSync(envPath, "utf8").match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m);
  if (m) key = m[1]; // keep an existing key so a funded wallet is never lost
}
let created = false;
if (!key) { key = Wallet.createRandom().privateKey; created = true; }

fs.writeFileSync(envPath, "PRIVATE_KEY=" + key + "\nISSUER_ADDRESS=" + issuer + "\n");
const address = new Wallet(key).address;

console.log(created ? "Created a new deploy wallet." : "Using the deploy wallet already in .env.");
console.log("");
console.log("  DEPLOY WALLET ADDRESS (public):", address);
console.log("  Approved issuer (your MetaMask):", issuer);
console.log("");
console.log("Now send test ETH to the deploy wallet address:");
console.log("  - Google faucet: https://cloud.google.com/application/web3/faucet/ethereum/sepolia");
console.log("  - or MetaMask (Sepolia) > Send > 0.01 ETH");
console.log("Then run:  npx hardhat run scripts/setup.js --network sepolia");
