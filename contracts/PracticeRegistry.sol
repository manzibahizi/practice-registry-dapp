// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PracticeRegistry
/// @notice Registry of document records. Approved issuers register the SHA-256 hash of a file
///         (and optionally its IPFS CID). Anyone can later check a file against a record id.
contract PracticeRegistry {
    struct Record {
        bytes32 docHash;   // SHA-256 of the file
        string cid;        // optional IPFS CID of the file
        address issuer;    // who registered it
        uint64 issuedAt;   // block timestamp
        bool revoked;      // true if cancelled
    }

    // ---------- Errors ----------
    error NotOwner();
    error NotIssuer();
    error ZeroAddress();
    error AlreadyIssuer(address account);
    error NotAnIssuer(address account);
    error EmptyHash();
    error AlreadyIssued(uint256 id);
    error RecordNotFound(uint256 id);
    error AlreadyRevoked(uint256 id);
    error NotAuthorised();

    // ---------- State ----------
    address public immutable owner;
    mapping(address => bool) public isIssuer;
    mapping(uint256 => Record) private _records;
    mapping(bytes32 => uint256) public idOfHash; // 0 = not registered
    uint256 public recordCount;

    // ---------- Events ----------
    event IssuerAdded(address indexed issuer);
    event IssuerRemoved(address indexed issuer);
    event RecordIssued(uint256 indexed id, bytes32 indexed docHash, address indexed issuer, string cid);
    event RecordRevoked(uint256 indexed id, address indexed by);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyIssuer() {
        if (!isIssuer[msg.sender]) revert NotIssuer();
        _;
    }

    constructor() {
        owner = msg.sender;
        isIssuer[msg.sender] = true; // the deployer can issue right away
        emit IssuerAdded(msg.sender);
    }

    function addIssuer(address account) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        if (isIssuer[account]) revert AlreadyIssuer(account);
        isIssuer[account] = true;
        emit IssuerAdded(account);
    }

    function removeIssuer(address account) external onlyOwner {
        if (!isIssuer[account]) revert NotAnIssuer(account);
        isIssuer[account] = false;
        emit IssuerRemoved(account);
    }

    /// @notice Register a file hash. Ids start at 1.
    function issue(bytes32 docHash, string calldata cid) external onlyIssuer returns (uint256 id) {
        if (docHash == bytes32(0)) revert EmptyHash();
        uint256 existing = idOfHash[docHash];
        if (existing != 0) revert AlreadyIssued(existing);

        id = ++recordCount;
        _records[id] = Record(docHash, cid, msg.sender, uint64(block.timestamp), false);
        idOfHash[docHash] = id;
        emit RecordIssued(id, docHash, msg.sender, cid);
    }

    /// @notice Cancel a record (the issuer who made it, or the owner).
    function revoke(uint256 id) external {
        Record storage r = _records[id];
        if (r.issuer == address(0)) revert RecordNotFound(id);
        if (r.revoked) revert AlreadyRevoked(id);
        if (msg.sender != r.issuer && msg.sender != owner) revert NotAuthorised();
        r.revoked = true;
        emit RecordRevoked(id, msg.sender);
    }

    function getRecord(uint256 id) external view returns (Record memory) {
        Record memory r = _records[id];
        if (r.issuer == address(0)) revert RecordNotFound(id);
        return r;
    }
}
