// Optional: deploy from the command line. Remix works too (see README).
const { ethers, network } = require("hardhat");
async function main() {
  const reg = await ethers.deployContract("PracticeRegistry");
  await reg.waitForDeployment();
  const receipt = await reg.deploymentTransaction().wait();
  console.log("Network       :", network.name);
  console.log("Contract      :", await reg.getAddress());
  console.log("Deploy block  :", receipt.blockNumber);
  console.log("Put these two values in docs/config.js");
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
