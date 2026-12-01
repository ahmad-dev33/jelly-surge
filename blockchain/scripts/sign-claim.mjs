/*
  Signs an EIP-712 claim for a player withdrawal.

  Usage (after deploying the vault):
    CLAIM_SIGNER_PRIVATE_KEY=0x... \
    VAULT_ADDRESS=0x... \
    CHAIN_ID=80002 \
    PLAYER=0x... \
    AMOUNT=125.5 \
    NONCE=0 \
    DEADLINE=1799999999 \
    node scripts/sign-claim.mjs

  In production this runs inside the backend, never on the client.
  The backend must:
    1. verify the player's off-chain gold balance,
    2. deduct it atomically,
    3. sign exactly one claim per nonce,
    4. store the claim so it cannot be re-signed.
*/

import { Wallet, parseUnits } from "ethers";

const {
  CLAIM_SIGNER_PRIVATE_KEY,
  VAULT_ADDRESS,
  CHAIN_ID = "80002",
  PLAYER,
  AMOUNT,
  NONCE = "0",
  DEADLINE
} = process.env;

for (const [key, value] of Object.entries({
  CLAIM_SIGNER_PRIVATE_KEY,
  VAULT_ADDRESS,
  PLAYER,
  AMOUNT,
  DEADLINE
})) {
  if (!value) {
    console.error(`Missing ${key}`);
    process.exit(1);
  }
}

const wallet = new Wallet(CLAIM_SIGNER_PRIVATE_KEY);

const domain = {
  name: "JellySurgeVault",
  version: "1",
  chainId: Number(CHAIN_ID),
  verifyingContract: VAULT_ADDRESS
};

const types = {
  Claim: [
    { name: "player", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" }
  ]
};

const value = {
  player: PLAYER,
  amount: parseUnits(AMOUNT, 18),
  nonce: BigInt(NONCE),
  deadline: BigInt(DEADLINE)
};

const signature = await wallet.signTypedData(domain, types, value);

console.log(JSON.stringify({
  signer: wallet.address,
  domain,
  types,
  value: {
    player: value.player,
    amount: value.amount.toString(),
    nonce: value.nonce.toString(),
    deadline: value.deadline.toString()
  },
  signature
}, null, 2));
