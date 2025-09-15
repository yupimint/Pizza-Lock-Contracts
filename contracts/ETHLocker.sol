// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface INFTMinter {
    function issueTicket(address to) external payable;
}

/// @title ETHLocker
/// @notice Locks exact ETH for a recipient, then forwards it to an NFT minter on unlock
contract ETHLocker is ReentrancyGuard {
    uint256 public constant TICKET_PRICE = 0.001 ether;

    struct LockInfo {
        uint256 amount;      // exact locked amount (TICKET_PRICE)
        address recipient;   // NFT recipient
    }

    mapping(address => LockInfo) public locks;
    address public immutable contractB; // VirtualPizzaRestaurant address

    event Locked(address indexed sender, address indexed recipient, uint256 amount);
    event Unlocked(address indexed sender, address indexed recipient, uint256 amount);

    constructor(address _contractB) {
        require(_contractB != address(0), "contractB is zero");
        contractB = _contractB;
    }

    /// @notice Lock exactly 0.008 ETH for a recipient
    function lockETH(address recipient) external payable nonReentrant {
        require(msg.value == TICKET_PRICE, "Must lock 0.001 ETH");
        require(recipient != address(0), "recipient is zero");
        require(locks[msg.sender].amount == 0, "Already locked");

        locks[msg.sender] = LockInfo({
            amount: msg.value,
            recipient: recipient
        });

        emit Locked(msg.sender, recipient, msg.value);
    }

    /// @notice Forward locked ETH to the minter and clear the lock
    function unlockETH() external nonReentrant {
        LockInfo storage info = locks[msg.sender];
        require(info.amount == TICKET_PRICE && info.recipient != address(0), "Nothing locked");

        INFTMinter(contractB).issueTicket{value: info.amount}(info.recipient);

        emit Unlocked(msg.sender, info.recipient, info.amount);
        delete locks[msg.sender];
    }

    receive() external payable {
        revert("Direct ETH not accepted");
    }

    fallback() external payable {
        revert("No function");
    }
}
