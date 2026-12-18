const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");

describe("PracticeRegistry", function () {
  const H1 = ethers.sha256(ethers.toUtf8Bytes("file one"));
  const H2 = ethers.sha256(ethers.toUtf8Bytes("file two"));

  async function deploy() {
    const [owner, issuer, stranger] = await ethers.getSigners();
    const reg = await ethers.deployContract("PracticeRegistry");
    return { reg, owner, issuer, stranger };
  }
  async function withRecord() {
    const base = await deploy();
    await base.reg.issue(H1, "bafyCID");
    return base;
  }

  it("makes the deployer owner and issuer", async function () {
    const { reg, owner } = await loadFixture(deploy);
    expect(await reg.owner()).to.equal(owner.address);
    expect(await reg.isIssuer(owner.address)).to.equal(true);
  });

  it("issues a record, emits RecordIssued and stores it", async function () {
    const { reg, owner } = await loadFixture(deploy);
    await expect(reg.issue(H1, "bafyCID")).to.emit(reg, "RecordIssued").withArgs(1, H1, owner.address, "bafyCID");
    const r = await reg.getRecord(1);
    expect(r.docHash).to.equal(H1);
    expect(r.cid).to.equal("bafyCID");
    expect(r.issuer).to.equal(owner.address);
    expect(r.revoked).to.equal(false);
    expect(await reg.idOfHash(H1)).to.equal(1);
    expect(await reg.recordCount()).to.equal(1);
  });

  it("accepts an empty CID and numbers records 1, 2, ...", async function () {
    const { reg } = await loadFixture(withRecord);
    await reg.issue(H2, "");
    expect(await reg.recordCount()).to.equal(2);
    expect((await reg.getRecord(2)).cid).to.equal("");
  });

  it("reverts with NotIssuer for a non-issuer", async function () {
    const { reg, stranger } = await loadFixture(deploy);
    await expect(reg.connect(stranger).issue(H1, "")).to.be.revertedWithCustomError(reg, "NotIssuer");
  });

  it("reverts with EmptyHash for a zero hash", async function () {
    const { reg } = await loadFixture(deploy);
    await expect(reg.issue(ethers.ZeroHash, "")).to.be.revertedWithCustomError(reg, "EmptyHash");
  });

  it("reverts with AlreadyIssued for a duplicate file", async function () {
    const { reg } = await loadFixture(withRecord);
    await expect(reg.issue(H1, "")).to.be.revertedWithCustomError(reg, "AlreadyIssued").withArgs(1);
  });

  it("getRecord reverts with RecordNotFound", async function () {
    const { reg } = await loadFixture(deploy);
    await expect(reg.getRecord(7)).to.be.revertedWithCustomError(reg, "RecordNotFound").withArgs(7);
  });

  it("adds and removes issuers with events", async function () {
    const { reg, issuer } = await loadFixture(deploy);
    await expect(reg.addIssuer(issuer.address)).to.emit(reg, "IssuerAdded").withArgs(issuer.address);
    await reg.connect(issuer).issue(H1, "");
    await expect(reg.removeIssuer(issuer.address)).to.emit(reg, "IssuerRemoved").withArgs(issuer.address);
    await expect(reg.connect(issuer).issue(H2, "")).to.be.revertedWithCustomError(reg, "NotIssuer");
  });

  it("guards issuer management", async function () {
    const { reg, issuer, stranger } = await loadFixture(deploy);
    await expect(reg.connect(stranger).addIssuer(issuer.address)).to.be.revertedWithCustomError(reg, "NotOwner");
    await expect(reg.addIssuer(ethers.ZeroAddress)).to.be.revertedWithCustomError(reg, "ZeroAddress");
    await reg.addIssuer(issuer.address);
    await expect(reg.addIssuer(issuer.address)).to.be.revertedWithCustomError(reg, "AlreadyIssuer");
    await expect(reg.removeIssuer(stranger.address)).to.be.revertedWithCustomError(reg, "NotAnIssuer");
    await expect(reg.connect(stranger).removeIssuer(issuer.address)).to.be.revertedWithCustomError(reg, "NotOwner");
  });

  it("revokes a record (issuer or owner) and emits RecordRevoked", async function () {
    const { reg, owner } = await loadFixture(withRecord);
    await expect(reg.revoke(1)).to.emit(reg, "RecordRevoked").withArgs(1, owner.address);
    expect((await reg.getRecord(1)).revoked).to.equal(true);
  });

  it("guards revoke", async function () {
    const { reg, stranger } = await loadFixture(withRecord);
    await expect(reg.connect(stranger).revoke(1)).to.be.revertedWithCustomError(reg, "NotAuthorised");
    await expect(reg.revoke(9)).to.be.revertedWithCustomError(reg, "RecordNotFound");
    await reg.revoke(1);
    await expect(reg.revoke(1)).to.be.revertedWithCustomError(reg, "AlreadyRevoked");
  });
});
