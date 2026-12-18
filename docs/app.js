/* Practice Registry web app: plain JavaScript + ethers v6 (no build step). */
(function () {
  "use strict";

  const cfg = window.APP_CONFIG;
  const { ethers } = window;

  // ---------- Contract interface (human-readable ABI) ----------
  const ABI = [
    "function issue(bytes32 docHash, string cid) returns (uint256 id)",
    "function getRecord(uint256 id) view returns (tuple(bytes32 docHash, string cid, address issuer, uint64 issuedAt, bool revoked))",
    "function isIssuer(address) view returns (bool)",
    "function idOfHash(bytes32) view returns (uint256)",
    "function recordCount() view returns (uint256)",
    "function owner() view returns (address)",
    "event IssuerAdded(address indexed issuer)",
    "event IssuerRemoved(address indexed issuer)",
    "event RecordIssued(uint256 indexed id, bytes32 indexed docHash, address indexed issuer, string cid)",
    "event RecordRevoked(uint256 indexed id, address indexed by)",
    "error NotOwner()",
    "error NotIssuer()",
    "error ZeroAddress()",
    "error AlreadyIssuer(address account)",
    "error NotAnIssuer(address account)",
    "error EmptyHash()",
    "error AlreadyIssued(uint256 id)",
    "error RecordNotFound(uint256 id)",
    "error AlreadyRevoked(uint256 id)",
    "error NotAuthorised()"
  ];
  const iface = new ethers.Interface(ABI);

  const NETWORKS = {
    1: "Ethereum Mainnet", 5: "Goerli", 10: "Optimism", 56: "BNB Chain", 137: "Polygon",
    8453: "Base", 17000: "Holesky", 42161: "Arbitrum One", 11155111: "Sepolia", 31337: "Hardhat Local"
  };

  // ---------- Small helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const short = (a) => (a ? a.slice(0, 6) + "..." + a.slice(-4) : "");
  const networkName = (id) => NETWORKS[id] || "Chain " + id;
  const txLink = (h) => '<a href="' + esc(cfg.EXPLORER) + "/tx/" + esc(h) + '" target="_blank" rel="noopener">' + esc(short(h)) + "</a>";
  const contractReady = () => ethers.isAddress(cfg.CONTRACT_ADDRESS) && cfg.CONTRACT_ADDRESS !== ethers.ZeroAddress;

  const state = { provider: null, signer: null, account: null, chainId: null, isIssuer: false };
  const readProvider = new ethers.JsonRpcProvider(cfg.READ_RPC, cfg.CHAIN_ID, { staticNetwork: true });

  const rightNetwork = () => state.chainId === cfg.CHAIN_ID;
  const connected = () => !!state.account;

  function setStatus(id, kind, html, spinner) {
    const el = $(id);
    el.className = "status " + kind;
    el.innerHTML = (spinner ? '<span class="spinner"></span>' : "") + html;
  }
  function clearStatus(id) { $(id).className = "status hidden"; $(id).innerHTML = ""; }

  function showBanner(kind, html) {
    const b = $("banner");
    b.className = "banner " + kind;
    b.innerHTML = html;
  }
  function hideBanner() { $("banner").className = "banner hidden"; }

  function setBusy(btn, busy, label) {
    if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || "Working..."; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }

  // ---------- Errors in plain words ----------
  function revertData(e) {
    const candidates = [e && e.data, e && e.error && e.error.data, e && e.info && e.info.error && e.info.error.data,
      e && e.info && e.info.error && e.info.error.data && e.info.error.data.data];
    for (const c of candidates) if (typeof c === "string" && /^0x[0-9a-fA-F]{8,}$/.test(c)) return c;
    return null;
  }

  function friendlyRevert(name, args) {
    const a = args ? Array.from(args) : [];
    const map = {
      NotIssuer: "Your account is not an approved issuer, so it cannot issue records.",
      EmptyHash: "The file hash is empty. Choose a real file.",
      AlreadyIssued: "This exact file is already registered as record #" + (a[0] !== undefined ? a[0] : "?") + ".",
      RecordNotFound: "There is no record with id " + (a[0] !== undefined ? a[0] : "?") + ".",
      NotOwner: "Only the contract owner can do that.",
      NotAuthorised: "You are not allowed to do that.",
      AlreadyRevoked: "That record is already revoked."
    };
    return map[name] || "The contract rejected the request (" + name + ").";
  }

  function explainError(e) {
    if (!e) return "Something went wrong.";
    const code = e.code, inner = e.info && e.info.error && e.info.error.code;
    if (code === "ACTION_REJECTED" || code === 4001 || inner === 4001) return "You rejected the request in your wallet. Nothing was sent.";
    if (code === "INSUFFICIENT_FUNDS") return "Not enough " + cfg.CHAIN_NAME + " ETH to pay the network fee. Get test ETH from a faucet.";
    if (e.revert && e.revert.name) return friendlyRevert(e.revert.name, e.revert.args);
    const data = revertData(e);
    if (data) {
      try { const p = iface.parseError(data); if (p) return friendlyRevert(p.name, p.args); } catch (_) { /* not one of our errors */ }
    }
    if (code === "NETWORK_ERROR" || code === "SERVER_ERROR" || code === "TIMEOUT") return "Cannot reach the network right now. Check your connection and try again.";
    return e.shortMessage || e.message || String(e);
  }

  // ---------- Files and hashing ----------
  function readFile(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error("Could not read the file."));
      fr.readAsArrayBuffer(file);
    });
  }

  async function hashFile(file) {
    const buf = await readFile(file);
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    return "0x" + Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function uploadToIpfs(file, jwt) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("pinataMetadata", JSON.stringify({ name: file.name }));
    const r = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
      method: "POST", headers: { Authorization: "Bearer " + jwt }, body: fd
    });
    if (!r.ok) throw new Error("IPFS upload failed (HTTP " + r.status + "). Check the JWT, or upload the file yourself and paste its CID.");
    const j = await r.json();
    return j.IpfsHash;
  }

  // ---------- Contract access ----------
  function readContract() {
    const provider = connected() && rightNetwork() && state.provider ? state.provider : readProvider;
    return new ethers.Contract(cfg.CONTRACT_ADDRESS, ABI, provider);
  }

  // ---------- Wallet ----------
  async function connect() {
    if (!window.ethereum) {
      showBanner("error", 'No wallet found in this browser. Install <a href="https://metamask.io/download/" target="_blank" rel="noopener">MetaMask</a> and reload the page. You can still verify files and read events without a wallet.');
      return;
    }
    const btn = $("connectBtn");
    setBusy(btn, true, "Connecting...");
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await refreshWallet();
    } catch (e) {
      showBanner("error", esc(explainError(e)));
    } finally {
      setBusy(btn, false);
      updateUI();
    }
  }

  async function refreshWallet() {
    if (!window.ethereum) return;
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    if (!accounts || !accounts.length) {
      state.provider = state.signer = state.account = state.chainId = null;
      state.isIssuer = false;
      updateUI();
      return;
    }
    state.provider = new ethers.BrowserProvider(window.ethereum);
    state.signer = await state.provider.getSigner();
    state.account = ethers.getAddress(accounts[0]);
    const net = await state.provider.getNetwork();
    state.chainId = Number(net.chainId);
    state.isIssuer = false;
    if (rightNetwork() && contractReady()) {
      try { state.isIssuer = await readContract().isIssuer(state.account); } catch (_) { /* shown by updateUI */ }
    }
    updateUI();
    loadEvents();
  }

  async function switchNetwork() {
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + cfg.CHAIN_ID.toString(16) }] });
    } catch (e) {
      if (e && (e.code === 4902 || (e.data && e.data.originalError && e.data.originalError.code === 4902))) {
        try { await window.ethereum.request({ method: "wallet_addEthereumChain", params: [Object.assign({}, cfg.CHAIN_PARAMS, { chainId: "0x" + cfg.CHAIN_ID.toString(16) })] }); }
        catch (e2) { showBanner("error", esc(explainError(e2))); }
      } else {
        showBanner("error", esc(explainError(e)));
      }
    }
    await refreshWallet();
  }

  function updateUI() {
    const isConn = connected();
    $("accountOut").textContent = isConn ? state.account : "Not connected";
    $("connectBtn").textContent = isConn ? "Wallet connected" : "Connect wallet";
    $("connectBtn").disabled = isConn;
    $("contractOut").textContent = contractReady() ? cfg.CONTRACT_ADDRESS : "Not set (edit config.js)";

    if (!isConn) {
      $("networkOut").innerHTML = '<span class="chip">Connect a wallet to see its network</span>';
      $("roleOut").textContent = "-";
    } else if (!rightNetwork()) {
      $("networkOut").innerHTML = '<span class="chip bad">' + esc(networkName(state.chainId)) + " (wrong network)</span>";
      $("roleOut").textContent = "-";
    } else {
      $("networkOut").innerHTML = '<span class="chip ok">' + esc(networkName(state.chainId)) + "</span>";
      $("roleOut").innerHTML = state.isIssuer
        ? '<span class="chip ok">Approved issuer</span>'
        : '<span class="chip warn">Not an issuer (you can still verify files)</span>';
    }

    $("switchBtn").textContent = "Switch to " + cfg.CHAIN_NAME;
    $("switchBtn").classList.toggle("hidden", !(isConn && !rightNetwork()));

    if (!contractReady()) {
      showBanner("warning", "The contract address is not set yet. Deploy the contract and put its address in <code>config.js</code>.");
    } else if (isConn && !rightNetwork()) {
      showBanner("warning", "Wrong network: your wallet is on <b>" + esc(networkName(state.chainId)) + "</b>. Switch to <b>" + esc(cfg.CHAIN_NAME) + "</b> to issue records.");
    } else {
      hideBanner();
    }

    const canWrite = isConn && rightNetwork() && contractReady();
    $("issueBtn").disabled = !canWrite;
    $("issueBtn").title = canWrite ? "" : "Connect your wallet on " + cfg.CHAIN_NAME + " first";
    $("verifyBtn").disabled = !contractReady();
  }

  // ---------- Issue ----------
  async function issue() {
    clearStatus("issueStatus");
    if (!(connected() && rightNetwork() && contractReady())) { setStatus("issueStatus", "error", "Connect your wallet on " + esc(cfg.CHAIN_NAME) + " first."); return; }
    if (!state.isIssuer) { setStatus("issueStatus", "error", "Your account is not an approved issuer, so it cannot issue records."); return; }
    const file = $("issueFile").files[0];
    if (!file) { setStatus("issueStatus", "error", "Choose a file first."); return; }

    const btn = $("issueBtn");
    setBusy(btn, true, "Working...");
    try {
      setStatus("issueStatus", "pending", "Reading the file and computing its hash...", true);
      const hash = await hashFile(file);

      const existing = await readContract().idOfHash(hash);
      if (existing > 0n) { setStatus("issueStatus", "error", esc(friendlyRevert("AlreadyIssued", [existing]))); return; }

      let cid = $("manualCid").value.trim();
      if ($("ipfsToggle").checked && !cid) {
        const jwt = $("pinataJwt").value.trim();
        if (!jwt) { setStatus("issueStatus", "error", "Paste your Pinata JWT, or untick the IPFS option."); return; }
        setStatus("issueStatus", "pending", "Uploading the file to IPFS...", true);
        cid = await uploadToIpfs(file, jwt);
      }

      setStatus("issueStatus", "pending", "Waiting for you to confirm in your wallet...", true);
      const c = new ethers.Contract(cfg.CONTRACT_ADDRESS, ABI, state.signer);
      const tx = await c.issue(hash, cid);

      setStatus("issueStatus", "pending", "Transaction sent (" + txLink(tx.hash) + "). Waiting for it to be mined...", true);
      const receipt = await tx.wait();
      if (!receipt || receipt.status !== 1) throw new Error("The transaction failed on-chain.");

      let id = null;
      for (const log of receipt.logs) {
        try { const p = iface.parseLog(log); if (p && p.name === "RecordIssued") id = p.args.id; } catch (_) { /* other log */ }
      }
      setStatus("issueStatus", "success",
        "Record issued" + (id !== null ? " with <b>id " + esc(id) + "</b>" : "") + " in block " + esc(receipt.blockNumber) +
        ". Transaction: " + txLink(tx.hash) + (cid ? '. File on IPFS: <a href="https://ipfs.io/ipfs/' + esc(cid) + '" target="_blank" rel="noopener">' + esc(short(cid)) + "</a>" : "") + ".");
      if (id !== null) $("verifyId").value = String(id);
      loadEvents();
    } catch (e) {
      setStatus("issueStatus", "error", esc(explainError(e)));
    } finally {
      setBusy(btn, false);
      updateUI();
    }
  }

  // ---------- Verify ----------
  async function verify() {
    clearStatus("verifyStatus");
    if (!contractReady()) { setStatus("verifyStatus", "error", "The contract address is not set in config.js."); return; }
    const idText = $("verifyId").value.trim();
    if (!/^[1-9][0-9]*$/.test(idText)) { setStatus("verifyStatus", "error", "Enter a record id (a whole number from 1)."); return; }
    const file = $("verifyFile").files[0];
    if (!file) { setStatus("verifyStatus", "error", "Choose the file you want to check."); return; }

    const btn = $("verifyBtn");
    setBusy(btn, true, "Checking...");
    try {
      setStatus("verifyStatus", "pending", "Computing the file hash and reading the record...", true);
      const hash = await hashFile(file);
      const rec = await readContract().getRecord(BigInt(idText));
      const match = rec.docHash.toLowerCase() === hash.toLowerCase();
      const when = new Date(Number(rec.issuedAt) * 1000).toLocaleString();
      const details =
        '<table class="details">' +
        "<tr><td>Record id</td><td>" + esc(idText) + "</td></tr>" +
        '<tr><td>Issued by</td><td class="mono">' + esc(rec.issuer) + "</td></tr>" +
        "<tr><td>Issued at</td><td>" + esc(when) + "</td></tr>" +
        '<tr><td>On-chain hash</td><td class="mono">' + esc(rec.docHash) + "</td></tr>" +
        '<tr><td>Your file hash</td><td class="mono">' + esc(hash) + "</td></tr>" +
        (rec.cid ? '<tr><td>IPFS</td><td><a href="https://ipfs.io/ipfs/' + esc(rec.cid) + '" target="_blank" rel="noopener">' + esc(rec.cid) + "</a></td></tr>" : "") +
        "</table>";
      if (match && !rec.revoked) setStatus("verifyStatus", "success", "<b>Valid.</b> This file matches record #" + esc(idText) + " exactly." + details);
      else if (match && rec.revoked) setStatus("verifyStatus", "warning", "<b>Matches, but revoked.</b> The file matches record #" + esc(idText) + ", but the issuer cancelled this record." + details);
      else setStatus("verifyStatus", "error", "<b>Not a match.</b> This file is different from the one registered under record #" + esc(idText) + "." + details);
    } catch (e) {
      setStatus("verifyStatus", "error", esc(explainError(e)));
    } finally {
      setBusy(btn, false);
      updateUI();
    }
  }

  // ---------- Event history ----------
  function renderEvent(ev) {
    const a = ev.args;
    let text = "";
    if (ev.eventName === "RecordIssued") text = "Record <b>#" + esc(a.id) + "</b> issued by <span class=\"mono\">" + esc(short(a.issuer)) + "</span><br><span class=\"mono\">" + esc(a.docHash) + "</span>" + (a.cid ? "<br>IPFS: " + esc(a.cid) : "");
    else if (ev.eventName === "RecordRevoked") text = "Record <b>#" + esc(a.id) + "</b> revoked by <span class=\"mono\">" + esc(short(a.by)) + "</span>";
    else if (ev.eventName === "IssuerAdded") text = "Issuer added: <span class=\"mono\">" + esc(a.issuer) + "</span>";
    else if (ev.eventName === "IssuerRemoved") text = "Issuer removed: <span class=\"mono\">" + esc(a.issuer) + "</span>";
    else text = esc(ev.eventName || "event");
    return '<li><div class="ev-head"><span class="ev-name">' + esc(ev.eventName) + '</span><span class="ev-meta">block ' + esc(ev.blockNumber) +
      " | " + txLink(ev.transactionHash) + "</span></div><div>" + text + "</div></li>";
  }

  let loadingEvents = false;
  async function loadEvents() {
    if (!contractReady()) { $("eventsList").innerHTML = ""; return; }
    if (loadingEvents) return;
    loadingEvents = true;
    const btn = $("refreshBtn");
    btn.disabled = true;
    setStatus("eventsStatus", "pending", "Loading events...", true);
    try {
      const c = readContract();
      const latest = await (c.runner.provider || readProvider).getBlockNumber();
      const chunk = cfg.LOG_CHUNK || 5000;
      let found = [];
      let to = latest;
      for (let i = 0; i < 60 && found.length < 10 && to >= cfg.DEPLOY_BLOCK; i++) {
        const from = Math.max(cfg.DEPLOY_BLOCK, to - chunk + 1);
        const part = await c.queryFilter("*", from, to);
        found = part.concat(found);
        to = from - 1;
      }
      found = found.filter((e) => e.eventName).slice(-10).reverse();
      $("eventsList").innerHTML = found.map(renderEvent).join("");
      if (found.length) setStatus("eventsStatus", "info", "Showing the last " + found.length + " event" + (found.length === 1 ? "" : "s") + ".");
      else setStatus("eventsStatus", "info", "No events yet. Issue the first record!");
    } catch (e) {
      setStatus("eventsStatus", "error", "Could not load events: " + esc(explainError(e)));
    } finally {
      loadingEvents = false;
      btn.disabled = false;
    }
  }

  // ---------- Wiring ----------
  async function onIssueFileChange() {
    const f = $("issueFile").files[0];
    $("issueHash").textContent = "-";
    if (!f) return;
    try { $("issueHash").textContent = await hashFile(f); } catch (e) { $("issueHash").textContent = "could not read the file"; }
  }

  function init() {
    $("connectBtn").addEventListener("click", connect);
    $("switchBtn").addEventListener("click", switchNetwork);
    $("issueBtn").addEventListener("click", issue);
    $("verifyBtn").addEventListener("click", verify);
    $("refreshBtn").addEventListener("click", loadEvents);
    $("issueFile").addEventListener("change", onIssueFileChange);
    $("ipfsToggle").addEventListener("change", () => $("jwtRow").classList.toggle("hidden", !$("ipfsToggle").checked));

    if (window.ethereum && window.ethereum.on) {
      window.ethereum.on("accountsChanged", () => refreshWallet().catch((e) => showBanner("error", esc(explainError(e)))));
      window.ethereum.on("chainChanged", () => refreshWallet().catch((e) => showBanner("error", esc(explainError(e)))));
    }
    updateUI();
    loadEvents();
    // Reconnect silently if the site is already authorised.
    if (window.ethereum) refreshWallet().catch(() => {});
  }

  window.__registryApp = { explainError, hashFile }; // handy for debugging in the console
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
