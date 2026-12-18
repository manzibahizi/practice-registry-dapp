// EDIT THESE after you deploy the contract (see README.md).
window.APP_CONFIG = {
  CONTRACT_ADDRESS: "0x9540a555c62634f4340Aa4f83cF5028154B282cb", // <- your deployed PracticeRegistry
  DEPLOY_BLOCK: 12362445,                                                  // <- block number of the deployment
  CHAIN_ID: 11155111,                                               // Sepolia
  CHAIN_NAME: "Sepolia",
  READ_RPC: "https://ethereum-sepolia-rpc.publicnode.com",          // public node used when no wallet is connected
  EXPLORER: "https://sepolia.etherscan.io",
  LOG_CHUNK: 5000,                                                  // blocks per event query
  CHAIN_PARAMS: {
    chainId: "0xaa36a7",
    chainName: "Sepolia",
    nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
    blockExplorerUrls: ["https://sepolia.etherscan.io"]
  }
};
