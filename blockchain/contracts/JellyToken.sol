// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title JellyToken (JELLY)
 * @notice Fixed-cap ERC-20 used to bridge in-game gold to an on-chain asset.
 *
 * Design notes:
 * - OpenZeppelin audited building blocks only.
 * - Hard cap enforced on mint, so the game economy cannot inflate forever.
 * - MINTER_ROLE should be held by the claim vault / treasury, not an EOA,
 *   in production. Renounce or move it to a multisig after deployment.
 * - Burnable so players can destroy tokens (sinks) if the economy needs it.
 */
contract JellyToken is ERC20, ERC20Burnable, ERC20Permit, AccessControl {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /// @notice Maximum total supply that can ever exist.
    uint256 public immutable cap;

    error CapExceeded(uint256 requested, uint256 remaining);
    error InvalidCap();

    constructor(uint256 initialSupply, uint256 cap_)
        ERC20("Jelly Surge", "JELLY")
        ERC20Permit("Jelly Surge")
    {
        if (cap_ < initialSupply) revert InvalidCap();
        cap = cap_;

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);

        if (initialSupply > 0) {
            _mint(msg.sender, initialSupply);
        }
    }

    /// @notice Mint new tokens up to the hard cap.
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        uint256 remaining = cap - totalSupply();
        if (amount > remaining) revert CapExceeded(amount, remaining);
        _mint(to, amount);
    }

    /// @notice Remaining mintable supply.
    function remainingSupply() external view returns (uint256) {
        return cap - totalSupply();
    }
}
