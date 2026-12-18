// Deploys PracticeRegistry. If ISSUER_ADDRESS is set in .env, that address is also made an approved issuer.
const { ethers, network } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying from:", deployer.address);

  const reg = await ethers.deployContract("PracticeRegistry");
  await reg.waitForDeployment();
  const receipt = await reg.deploymentTransaction().wait();

  const issuer = process.env.ISSUER_ADDRESS;
  if (issuer && ethers.isAddress(issuer) && issuer.toLowerCase() !== deployer.address.toLowerCase()) {
    const tx = await reg.addIssuer(issuer);
    await tx.wait();
    console.log("Added approved issuer:", issuer);
  }

  console.log("Network       :", network.name);
  console.log("Contract      :", await reg.getAddress());
  console.log("Deploy block  :", receipt.blockNumber);
  console.log("Put the contract address and the deploy block in docs/config.js");
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
