/*
  Deploys JellyToken + GoldClaimVault and funds the vault.

  Usage:
    npx hardhat run scripts/deploy.js --network amoy

  Environment:
    DEPLOYER_PRIVATE_KEY  wallet that pays gas and owns the contracts
    TOKEN_CAP             max supply, default 1,000,000,000 JELLY
    INITIAL_SUPPLY        minted at deploy, default 100,000,000 JELLY
    VAULT_FUND            moved into the vault for claims, default 10,000,000 JELLY
    CLAIM_SIGNER          backend signer address, defaults to the deployer
*/

const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const cap = hre.ethers.parseUnits(process.env.TOKEN_CAP || "1000000000", 18);
  const initial = hre.ethers.parseUnits(process.env.INITIAL_SUPPLY || "100000000", 18);
  const vaultFund = hre.ethers.parseUnits(process.env.VAULT_FUND || "10000000", 18);
  const signer = process.env.CLAIM_SIGNER || deployer.address;

  console.log(`Deployer: ${deployer.address}`);
  console.log(`Network:  ${hre.network.name}`);

  const Token = await hre.ethers.getContractFactory("JellyToken");
  const token = await Token.deploy(initial, cap);
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();

  const Vault = await hre.ethers.getContractFactory("GoldClaimVault");
  const vault = await Vault.deploy(tokenAddress, signer);
  await vault.waitForDeployment();
  const vaultAddress = await vault.getAddress();

  if (vaultFund > 0n) {
    await (await token.transfer(vaultAddress, vaultFund)).wait();
  }

  console.log(JSON.stringify({
    network: hre.network.name,
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    token: tokenAddress,
    vault: vaultAddress,
    signer,
    tokenCap: cap.toString(),
    initialSupply: initial.toString(),
    vaultFund: vaultFund.toString()
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
