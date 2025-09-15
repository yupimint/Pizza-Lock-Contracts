// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";

contract VirtualPizzaRestaurant is ERC721URIStorage {
    uint256 public nextTokenId;
    string public baseTokenUri; 

    constructor() ERC721("VirtualPizzaRestaurant", "PTICKET") {
        baseTokenUri = "ipfs://bafkreidgdvoc5zkgcs2w7m7wp5nuwzpl5nbt4byttcp5y37vhnt5lpdtoi";
    }

     /// @notice issue a ticket NFT to the specified address
    function issueTicket(address to) external payable {
        require(msg.value == 0.001 ether, "Must issue with exactly 0.001 ETH");
        uint256 tokenId = nextTokenId++;
        _mint(to, tokenId);
        _setTokenURI(tokenId, baseTokenUri);
    }

    // withdraw function to transfer out the accumulated ETH
}
