// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title GoldClaimVault
 * @notice Redeems off-chain game gold for on-chain JELLY using signed claims.
 *
 * Flow:
 * 1. Player requests a withdrawal in the game (server deducts gold immediately).
 * 2. The backend "oracle" signs an EIP-712 Claim(player, amount, nonce, deadline).
 * 3. Player calls claim(...) and receives JELLY from this vault.
 * 4. The nonce prevents replay; the deadline limits the signature lifetime.
 *
 * Security notes:
 * - The signer key is hot-ish. Keep it isolated, rate-limited by the backend,
 *   and rotate it with setSigner if compromised.
 * - Ownership should be a multisig (Safe) in production.
 * - Fund the vault with a bounded amount; top it up from the treasury.
 * - This contract does not custody user keys and cannot move player funds.
 */
contract GoldClaimVault is EIP712, Ownable2Step {
    using SafeERC20 for IERC20;

    bytes32 private constant CLAIM_TYPEHASH =
        keccak256("Claim(address player,uint256 amount,uint256 nonce,uint256 deadline)");

    IERC20 public immutable token;
    address public signer;

    /// @notice Next expected nonce per player.
    mapping(address => uint256) public nonces;

    event Claimed(address indexed player, uint256 amount, uint256 nonce);
    event SignerUpdated(address indexed previousSigner, address indexed newSigner);
    event Funded(address indexed from, uint256 amount);

    error Expired();
    error BadNonce(uint256 expected, uint256 provided);
    error BadSignature();
    error ZeroAddress();

    constructor(IERC20 token_, address signer_)
        EIP712("JellySurgeVault", "1")
        Ownable(msg.sender)
    {
        if (address(token_) == address(0) || signer_ == address(0)) revert ZeroAddress();
        token = token_;
        signer = signer_;
    }

    /// @notice Rotate the backend signing key (owner only, ideally a multisig).
    function setSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert ZeroAddress();
        emit SignerUpdated(signer, newSigner);
        signer = newSigner;
    }

    /// @notice Deposit JELLY into the vault so claims can be paid.
    function fund(uint256 amount) external {
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Funded(msg.sender, amount);
    }

    /// @notice Redeem a backend-signed claim.
    function claim(uint256 amount, uint256 nonce, uint256 deadline, bytes calldata signature) external {
        if (block.timestamp > deadline) revert Expired();

        uint256 expected = nonces[msg.sender];
        if (nonce != expected) revert BadNonce(expected, nonce);

        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(CLAIM_TYPEHASH, msg.sender, amount, nonce, deadline))
        );
        if (ECDSA.recover(digest, signature) != signer) revert BadSignature();

        nonces[msg.sender] = expected + 1;
        token.safeTransfer(msg.sender, amount);

        emit Claimed(msg.sender, amount, nonce);
    }

    /// @notice Domain separator for client-side signing.
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    /// @notice Type hash for client-side signing.
    function claimTypehash() external pure returns (bytes32) {
        return CLAIM_TYPEHASH;
    }
}
