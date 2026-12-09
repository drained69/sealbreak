import { useEffect, useState } from "react";
import { verifyRound, type Bundle, type Check, type RoundCard, type RoundOnChain } from "@sealed-arena/shared";
import { arena, publicClient } from "./chain";
import { fetchBlob } from "./blobs";

export interface Verification { running: boolean; checks: Check[]; ok?: boolean; bundle?: Bundle; card?: RoundCard; round?: RoundOnChain; error?: string }

const cache = new Map<string, Promise<Awaited<ReturnType<typeof verifyRound>>>>();

/** Verify a round from Arc + Walrus once per (round, status, pick state), shared by every panel on the page. */
export function useVerification(id: number, status: number, picked: boolean): Verification {
  const [st, setSt] = useState<Verification>({ running: true, checks: [] });
  useEffect(() => {
    let dead = false;
    const key = `${id}:${status}:${picked}`;
    let p = cache.get(key);
    if (!p) {
      p = verifyRound({ publicClient: publicClient as never, arena: arena.address, roundId: BigInt(id), fetchBlob });
      p.catch(() => cache.delete(key));
      cache.set(key, p);
    }
    setSt({ running: true, checks: [] });
    p.then((r) => !dead && setSt({ running: false, checks: r.checks, ok: r.ok, bundle: r.bundle, card: r.card, round: r.round }))
      .catch((e) => !dead && setSt({ running: false, checks: [], error: (e as Error).message }));
    return () => { dead = true; };
  }, [id, status, picked]);
  return st;
}
