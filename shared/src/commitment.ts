import { encodeAbiParameters, keccak256, toBytes, type Hex } from "viem";

/** keccak256("SEALED_ARENA_V1"), mirrors SealedArena.DOMAIN. */
export const DOMAIN: Hex = keccak256(toBytes("SEALED_ARENA_V1"));

/** Mirrors SealedArena.computeCommitment. */
export function computeCommitment(outcome: number, key: Hex, transcriptHash: Hex): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint8" }, { type: "bytes32" }, { type: "bytes32" }],
      [DOMAIN, outcome, key, transcriptHash],
    ),
  );
}
