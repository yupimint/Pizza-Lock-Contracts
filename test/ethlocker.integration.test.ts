import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { parseEther } from "viem";

describe("ETHLocker <-> VirtualPizzaRestaurant (integration) [node:test + viem]", async () => {
  // Connect once to viem helpers and public client
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();

  const PRICE = parseEther("0.004");
  const FIXED_URI =
    "ipfs://bafkreidgdvoc5zkgcs2w7m7wp5nuwzpl5nbt4byttcp5y37vhnt5lpdtoi";
  const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

  it("locks via ETHLocker and mints a real NFT in VirtualPizzaRestaurant on unlock", async () => {
    // 1) Deploy real contracts
    const vpr = await viem.deployContract("VirtualPizzaRestaurant"); // no constructor args; fixed URI inside
    const locker = await viem.deployContract("ETHLocker", [vpr.address]);

    // 2) Get accounts: deployer, payer (alice), recipient (bob)
    const [deployer, alice, bob] = await viem.getWalletClients();

    // --- LOCK PHASE ----------------------------------------------------------
    // Record block boundary and balances
    const fromBlockForLocked = await publicClient.getBlockNumber();
    const lockerBalBefore = await publicClient.getBalance({ address: locker.address });

    // Lock exact price to bob
    const lockTx = await locker.write.lockETH([bob.account.address], {
      value: PRICE,
      account: alice.account,
    });
    await publicClient.waitForTransactionReceipt({ hash: lockTx });

    // Locker should hold the ETH until unlock
    const lockerBalAfterLock = await publicClient.getBalance({ address: locker.address });
    assert.equal(lockerBalAfterLock - lockerBalBefore, PRICE, "locker should hold 0.008 ETH after lock");

    // Storage check
    const lockInfoAfterLock = await locker.read.locks([alice.account.address]);
    assert.equal(lockInfoAfterLock[0], PRICE, "amount should equal PRICE");
    assert.equal(lockInfoAfterLock[1].toLowerCase(), bob.account.address.toLowerCase(), "recipient should be bob");

    // Locked event check
    const lockedEvents = await publicClient.getContractEvents({
      address: locker.address,
      abi: locker.abi,
      eventName: "Locked",
      fromBlock: fromBlockForLocked,
      strict: true,
    });
    assert.equal(lockedEvents.length, 1, "Locked should be emitted exactly once");
    assert.equal(lockedEvents[0].args.sender.toLowerCase(), alice.account.address.toLowerCase());
    assert.equal(lockedEvents[0].args.recipient.toLowerCase(), bob.account.address.toLowerCase());
    assert.equal(lockedEvents[0].args.amount, PRICE);

    // --- UNLOCK + MINT PHASE -------------------------------------------------
    // Next token ID (the token that will be minted)
    const nextBefore = await vpr.read.nextTokenId();

    // Balances before unlock
    const fromBlockForUnlocked = await publicClient.getBlockNumber();
    const vprBalBefore = await publicClient.getBalance({ address: vpr.address });

    // Unlock -> ETHLocker forwards value to VPR.issueTicket(bob)
    const unlockTx = await locker.write.unlockETH({ account: alice.account });
    await publicClient.waitForTransactionReceipt({ hash: unlockTx });

    // Balances after unlock
    const lockerBalAfterUnlock = await publicClient.getBalance({ address: locker.address });
    const vprBalAfter = await publicClient.getBalance({ address: vpr.address });

    assert.equal(
      lockerBalAfterUnlock,
      lockerBalAfterLock - PRICE,
      "locker balance should decrease by PRICE on unlock"
    );
    assert.equal(
      vprBalAfter,
      vprBalBefore + PRICE,
      "VPR balance should increase by PRICE on unlock"
    );

    // Storage cleared
    const lockInfoAfterUnlock = await locker.read.locks([alice.account.address]);
    assert.equal(lockInfoAfterUnlock[0], 0n, "amount should be zeroed");
    assert.equal(lockInfoAfterUnlock[1], ZERO_ADDR, "recipient should reset to zero address");

    // Unlocked event check
    const unlockedEvents = await publicClient.getContractEvents({
      address: locker.address,
      abi: locker.abi,
      eventName: "Unlocked",
      fromBlock: fromBlockForUnlocked,
      strict: true,
    });
    assert.equal(unlockedEvents.length, 1, "Unlocked should be emitted exactly once");
    assert.equal(unlockedEvents[0].args.sender.toLowerCase(), alice.account.address.toLowerCase());
    assert.equal(unlockedEvents[0].args.recipient.toLowerCase(), bob.account.address.toLowerCase());
    assert.equal(unlockedEvents[0].args.amount, PRICE);

    // --- NFT ASSERTIONS ------------------------------------------------------
    // The minted token should be `nextBefore`, owned by bob, with the fixed tokenURI
    const owner = await vpr.read.ownerOf([nextBefore]);
    assert.equal(owner.toLowerCase(), bob.account.address.toLowerCase(), "minted token owner should be bob");

    const tokenUri = await vpr.read.tokenURI([nextBefore]);
    assert.equal(tokenUri, FIXED_URI, "tokenURI should match the fixed baseTokenUri");

    const nextAfter = await vpr.read.nextTokenId();
    assert.equal(nextAfter, nextBefore + 1n, "nextTokenId should increment by 1");
  });
});
