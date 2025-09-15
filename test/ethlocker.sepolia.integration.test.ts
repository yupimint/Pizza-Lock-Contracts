import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { parseEther } from "viem";
import fs from "node:fs";
import path from "node:path";

/** Try to resolve a deployed address from Ignition; fallback to env var. */
function getAddressFromIgnitionOrEnv(
  moduleName: string,
  contractName: string,
  envVar: string
): string {
  // 1) Try Ignition deployments (chain-11155111 = Sepolia)
  try {
    const file = path.join(
      process.cwd(),
      "ignition",
      "deployments",
      "chain-11155111",
      "deployed_addresses.json"
    );
    if (fs.existsSync(file)) {
      const json = JSON.parse(fs.readFileSync(file, "utf8"));
      const key = `${moduleName}#${contractName}`;
      if (json[key]) return json[key];
    }
  } catch (_) {
    // ignore and fallback
  }

  // 2) Fallback to env var
  const addr = process.env[envVar];
  if (!addr) {
    throw new Error(
      `Missing address for ${contractName}. Provide ${envVar} or ensure Ignition deployments exist.`
    );
  }
  return addr;
}

describe("ETHLocker <-> VirtualPizzaRestaurant on Sepolia (integration)", async () => {
  // Connect to the configured network (Sepolia) via viem
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();

  // Resolve contract addresses (Ignition first, then env)
  const VPR_ADDRESS = getAddressFromIgnitionOrEnv(
    "PizzaModule",
    "VirtualPizzaRestaurant",
    "VPR_ADDRESS"
  );
  const LOCKER_ADDRESS = getAddressFromIgnitionOrEnv(
    "PizzaModule",
    "ETHLocker",
    "LOCKER_ADDRESS"
  );

  // Recipient (wallet that should receive the NFT)
  const RECIPIENT =
    process.env.RECIPIENT_ADDRESS ??
    (() => {
      throw new Error("RECIPIENT_ADDRESS is required in .env");
    })();

  // Attach to deployed contracts
  const vpr = await viem.getContractAt("VirtualPizzaRestaurant", VPR_ADDRESS);
  const locker = await viem.getContractAt("ETHLocker", LOCKER_ADDRESS);

  // Get the funded account from hardhat.config.ts (SEPOLIA_PRIVATE_KEY)
  const [sender] = await viem.getWalletClients();

  // Constants
  const PRICE = parseEther("0.001");

  it("locks via ETHLocker and mints an NFT to RECIPIENT on unlock", async () => {
    // --- LOCK ---
    const fromBlockForLock = await publicClient.getBlockNumber();
    const lockerBalBefore = await publicClient.getBalance({ address: locker.address });

    const lockTx = await locker.write.lockETH([RECIPIENT], {
      value: PRICE,
      account: sender.account,
    });
    const lockRcpt = await publicClient.waitForTransactionReceipt({ hash: lockTx });
    assert.equal(lockRcpt.status, "success", "lock tx should succeed");

    // Locker holds the value
    const lockerBalAfterLock = await publicClient.getBalance({ address: locker.address });
    assert.equal(
      lockerBalAfterLock - lockerBalBefore,
      PRICE,
      "locker should hold exactly PRICE after lock"
    );

    // Locked event
    const lockedEvents = await publicClient.getContractEvents({
      address: locker.address,
      abi: locker.abi,
      eventName: "Locked",
      fromBlock: fromBlockForLock,
      strict: true,
    });
    assert.equal(lockedEvents.length, 1, "Locked should be emitted once");
    assert.equal(
      lockedEvents[0].args.recipient.toLowerCase(),
      RECIPIENT.toLowerCase()
    );

    // --- UNLOCK + MINT ---
    // Read the next token id before mint
    const nextBefore = await vpr.read.nextTokenId();

    const fromBlockForUnlock = await publicClient.getBlockNumber();
    const vprBalBefore = await publicClient.getBalance({ address: vpr.address });

    const unlockTx = await locker.write.unlockETH({ account: sender.account });
    const unlockRcpt = await publicClient.waitForTransactionReceipt({ hash: unlockTx });
    assert.equal(unlockRcpt.status, "success", "unlock tx should succeed");

    // Value moved: locker -> vpr
    const lockerBalAfterUnlock = await publicClient.getBalance({ address: locker.address });
    const vprBalAfter = await publicClient.getBalance({ address: vpr.address });
    assert.equal(
      lockerBalAfterUnlock,
      lockerBalAfterLock - PRICE,
      "locker should decrease by PRICE"
    );
    assert.equal(vprBalAfter, vprBalBefore + PRICE, "vpr should increase by PRICE");

    // Unlocked event
    const unlockedEvents = await publicClient.getContractEvents({
      address: locker.address,
      abi: locker.abi,
      eventName: "Unlocked",
      fromBlock: fromBlockForUnlock,
      strict: true,
    });
    assert.equal(unlockedEvents.length, 1, "Unlocked should be emitted once");

    // --- NFT ASSERTIONS ---
    // The minted token should be nextBefore, owned by RECIPIENT
    const owner = await vpr.read.ownerOf([nextBefore]);
    assert.equal(
      owner.toLowerCase(),
      RECIPIENT.toLowerCase(),
      "minted token owner should be RECIPIENT"
    );

    // tokenURI should match the contract's baseTokenUri
    const tokenUri = await vpr.read.tokenURI([nextBefore]);
    const baseUri = await vpr.read.baseTokenUri();
    assert.equal(tokenUri, baseUri, "tokenURI should equal baseTokenUri");

    // nextTokenId increments by 1
    const nextAfter = await vpr.read.nextTokenId();
    assert.equal(nextAfter, nextBefore + 1n);

    // Log info for wallet import (manual step)
    console.log("Minted tokenId:", nextBefore.toString());
    console.log("Contract (VPR):", VPR_ADDRESS);
    console.log("Recipient:", RECIPIENT);
    console.log("tokenURI:", tokenUri);
  });
});
