import { encodeAbiParameters, keccak256, toBytes, stringToHex, type Hex } from "viem";

/** keccak256("SEALED_ARENA_V2"), mirrors SealedArena.DOMAIN. */
export const DOMAIN: Hex = keccak256(toBytes("SEALED_ARENA_V2"));

/** Mirrors SealedArena.computeCommitment: binds every sealed match's outcome, the key and the bundle hash. */
export function computeCommitment(outcomes: readonly number[], key: Hex, transcriptHash: Hex): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint8[]" }, { type: "bytes32" }, { type: "bytes32" }],
      [DOMAIN, outcomes, key, transcriptHash],
    ),
  );
}

/** On-chain id of a fighter (bytes32 of its short string id), as used by coach() and createRound(). */
export const fighterKey = (id: string): Hex => stringToHex(id, { size: 32 });

/** Mirrors SealedArena's pick: keccak256(abi.encode(blockHash, roundId)) % numMatches. */
export function pickIndex(blockHash: Hex, roundId: bigint, numMatches: number): number {
  const h = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [blockHash, roundId]));
  return Number(BigInt(h) % BigInt(numMatches));
}
