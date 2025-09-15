// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface INFTMinter {
    function issueTicket(address to) external payable;
}

/// @dev Minimal mock that records last call and accepts ETH
contract MockMinter is INFTMinter {
    address public lastTo;
    uint256 public lastValue;
    uint256 public calls;

    event MockIssued(address indexed to, uint256 value);

    function issueTicket(address to) external payable override {
        lastTo = to;
        lastValue = msg.value;
        calls += 1;
        emit MockIssued(to, msg.value);
    }
}
