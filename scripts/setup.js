// Step 2: waits for the deploy wallet to be funded, deploys PracticeRegistry,
// approves your MetaMask account as issuer and writes the address into docs/config.js.
// Usage:  npx hardhat run scripts/setup.js --network sepolia
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const MIN = ethers.parseEther("0.002");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const signers = await ethers.getSigners();
  if (!signers.length) throw new Error("No deploy wallet found. Run step 1 first: node scripts/make-wallet.js 0xYourMetaMaskAddress");
  const deployer = signers[0];
  console.log("Deploy wallet:", deployer.address, "| network:", network.name);

  let balance = await ethers.provider.getBalance(deployer.address);
  if (balance < MIN) {
    console.log("Waiting for test ETH to arrive (checking every 10 s, up to 10 minutes)...");
    for (let i = 0; i < 60 && balance < MIN; i++) {
      await sleep(10000);
      balance = await ethers.provider.getBalance(deployer.address);
      process.stdout.write(".");
    }
    console.log("");
    if (balance < MIN) throw new Error("Still no test ETH. Fund " + deployer.address + " and run this command again.");
  }
  console.log("Balance:", ethers.formatEther(balance), "ETH. Deploying...");

  const reg = await ethers.deployContract("PracticeRegistry");
  await reg.waitForDeployment();
  const receipt = await reg.deploymentTransaction().wait();
  const address = await reg.getAddress();

  const issuer = process.env.ISSUER_ADDRESS;
  if (issuer && ethers.isAddress(issuer) && issuer.toLowerCase() !== deployer.address.toLowerCase()) {
    await (await reg.addIssuer(issuer)).wait();
    console.log("Approved issuer added:", issuer);
  }

  const cfgPath = path.join(__dirname, "..", "docs", "config.js");
  let cfg = fs.readFileSync(cfgPath, "utf8");
  cfg = cfg.replace(/CONTRACT_ADDRESS: "0x[0-9a-fA-F]{40}"/, 'CONTRACT_ADDRESS: "' + address + '"')
           .replace(/DEPLOY_BLOCK: \d+/, "DEPLOY_BLOCK: " + receipt.blockNumber);
  fs.writeFileSync(cfgPath, cfg);

  console.log("");
  console.log("DONE");
  console.log("  Contract     :", address);
  console.log("  Deploy block :", receipt.blockNumber);
  console.log("  docs/config.js was updated for you.");
  console.log("");
  console.log("Next:  npx serve docs   then open http://localhost:3000 in Chrome");
}
main().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
