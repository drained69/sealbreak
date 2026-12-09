import { useEffect, useState } from "react";
import type { Address } from "viem";
import { verifyRound, type Check, type Transcript } from "@sealed-arena/shared";
import { arena, errorMessage, publicClient, usdc, write } from "../lib/chain";
import { fetchBlob } from "../lib/blobs";
import { phaseOf, refreshAccount, refreshRound, useStore, type RoundView } from "../lib/store";
import { fmtUsdc, parseUsdc, payoutMultiple, short } from "../lib/format";
import { blobUrl, explorerAddress, explorerTx, NETWORK, WALRUSCAN_URL } from "../config";
import { href } from "../lib/router";
import { Avatar, Countdown, Copy, DRAW_STYLE, Ext, PhaseBadge } from "../components/bits";
import { Replay } from "../replay/Replay";
import { JournalPanel } from "../components/Journal";

export function RoundPage({ id }: { id: number }) {
  const s = useStore();
  const v = s.rounds.get(id);
  useEffect(() => { void refreshRound(id).catch(() => {}); }, [id]);

  if (!v) return <div className="wrap"><div className="empty" style={{ marginTop: 40 }}>{s.loaded ? `Round #${id} not found.` : "Loading round from Arc…"}</div></div>;
  const phase = phaseOf(v.r);
  const card = v.card;

  return (
    <div className="wrap">
      <div className="roundhead">
        <div>
          <a className="muted small" href={href("")}>← All rounds</a>
          <div className="row" style={{ margin: "10px 0 6px" }}>
            <PhaseBadge phase={phase} />
            <span className="muted small">Round #{id}{card ? ` · ${card.game.emoji} ${card.game.name}` : ""}</span>
          </div>
          <h1>{card ? card.fighters.map((f) => f.name).join(" vs ") : "Round"}</h1>
          {card && <p className="muted" style={{ margin: "6px 0 0" }}>{card.game.tagline}</p>}
        </div>
        <div className="countdown">
          {phase === "betting" && <><span className="muted small">Betting closes in</span><b><Countdown to={Number(v.r.bettingEndsAt)} /></b></>}
          {phase === "unsealing" && <><span className="muted small">House must unseal within</span><b className="pulse"><Countdown to={Number(v.r.revealDeadline)} /></b></>}
          {phase === "revealed" && <><span className="muted small">Total pool</span><b>{fmtUsdc(v.r.totalPool)} USDC</b></>}
        </div>
      </div>

      {v.cardError && <div className="notice err">Couldn't load the public card from Walrus: {v.cardError}</div>}

      <div className="layout">
        <div className="stack">
          {card && <BetPanel v={v} />}
          {phase === "revealed" && <ReplaySection v={v} />}
          {card && <JournalPanel fighters={card.fighters} />}
          {card && (
            <div className="panel">
              <h3>📜 Rules the fighters played under</h3>
              <p className="muted small" style={{ marginBottom: 0 }}>{card.rules}</p>
            </div>
          )}
        </div>
        <div className="stack">
          <ClaimPanel v={v} />
          <SealPanel v={v} />
          <VerifyPanel v={v} />
        </div>
      </div>
    </div>
  );
}

function BetPanel({ v }: { v: RoundView }) {
  const s = useStore();
  const card = v.card!;
  const phase = phaseOf(v.r);
  const open = phase === "betting";
  const [sel, setSel] = useState<number | null>(null);
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string }>();
  const [stakes, setStakes] = useState<bigint[]>([]);

  useEffect(() => {
    if (!s.account) return setStakes([]);
    publicClient.readContract({ ...arena, functionName: "getStakes", args: [BigInt(v.id), s.account] })
      .then((x) => setStakes([...(x as readonly bigint[])])).catch(() => {});
  }, [s.account, v.id, v.r.totalPool]);

  let amt = 0n;
  try { amt = parseUsdc(amount); } catch { /* invalid input */ }
  const total = v.r.totalPool;
  const needsApproval = s.allowance !== undefined && s.allowance < amt;
  const tooSmall = s.minBet !== undefined && amt < s.minBet;
  const insufficient = s.balance !== undefined && amt > s.balance;
  const projected = sel === null || amt === 0n ? null
    : (Number(amt) * (Number(total + amt) * (1 - v.r.feeBps / 10_000))) / Number((v.pools[sel] ?? 0n) + amt);

  const place = async () => {
    if (!s.account || sel === null) return;
    setMsg(undefined);
    try {
      if (needsApproval) {
        setBusy("Approving USDC…");
        await write(s.account, { ...usdc, functionName: "approve", args: [arena.address, 2n ** 255n] });
      }
      setBusy("Placing bet…");
      const tx = await write(s.account, { ...arena, functionName: "bet", args: [BigInt(v.id), sel, amt] });
      setMsg({ ok: true, text: `Bet placed: ${amount} USDC on ${card.outcomes[sel]}.`, tx });
      await Promise.all([refreshRound(v.id), refreshAccount()]);
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="panel stack">
      <div className="row between">
        <h2>{open ? "Pick your winner" : "Market"}</h2>
        <span className="muted small">pool {fmtUsdc(total)} USDC · fee {(v.r.feeBps / 100).toFixed(1)}%</span>
      </div>
      <div className="grid" style={{ gap: 8 }}>
        {card.outcomes.map((label, i) => {
          const f = card.fighters[i] ?? { ...DRAW_STYLE, name: label, model: "" };
          const pool = v.pools[i] ?? 0n;
          const mult = payoutMultiple(pool, total, v.r.feeBps);
          const won = v.r.status === 2 && v.r.outcome === i;
          const mine = stakes[i] ?? 0n;
          return (
            <button key={i} className={`outcome${sel === i ? " sel" : ""}${won ? " winner" : ""}`} disabled={!open} onClick={() => setSel(i)}>
              <Avatar f={f} lg />
              <div>
                <div style={{ fontWeight: 700 }}>{label} {won && <span className="crown">♛ winner</span>}</div>
                <div className="meta">
                  {i < card.fighters.length ? (card.fighters[i]!.model === "heuristic" ? "built-in brain" : card.fighters[i]!.model) : "dead heat: identical scores"}
                  {" · "}{fmtUsdc(pool)} USDC backed
                  {mine > 0n && <b style={{ color: "var(--seal)" }}> · you: {fmtUsdc(mine)}</b>}
                </div>
              </div>
              <div className="mult">{mult ? `${mult.toFixed(2)}×` : "-"}<small>{mult ? "current payout" : "no bets yet"}</small></div>
            </button>
          );
        })}
      </div>

      {open && (
        <>
          <div className="amount">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Bet amount in USDC" />
            <span>USDC</span>
          </div>
          <div className="row between wrapflex">
            <div className="chips">
              {["1", "5", "10", "25", "100"].map((x) => <button key={x} className="btn small" onClick={() => setAmount(x)}>{x}</button>)}
            </div>
            {projected !== null && <span className="small muted">if it wins: <b style={{ color: "var(--good)" }}>≈{(projected / 1e6).toFixed(2)} USDC</b></span>}
          </div>
          {!s.account ? (
            <div className="notice">Connect a wallet to bet. {NETWORK === "arc" ? "You'll need Arc testnet USDC (it's also the gas token)." : ""}</div>
          ) : (
            <button className="btn primary block" disabled={sel === null || amt === 0n || tooSmall || insufficient || !!busy} onClick={place}>
              {busy ?? (sel === null ? "Choose an outcome" : tooSmall ? `Minimum bet is ${fmtUsdc(s.minBet!)} USDC` : insufficient ? "Not enough USDC" : `${needsApproval ? "Approve & bet" : "Bet"} ${amount} USDC on ${card.outcomes[sel]}`)}
            </button>
          )}
          <p className="tiny faint" style={{ margin: 0 }}>
            The result already exists. It was sealed on Walrus {card.sealedAt ? `at ${new Date(card.sealedAt).toLocaleString()}` : ""}, before this market opened, and nobody outside the house can read it until the reveal. Odds move as people bet; payouts are split pro-rata among winners when the round unseals.
          </p>
        </>
      )}
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`}>{msg.text} {msg.tx && explorerTx(msg.tx) && <Ext href={explorerTx(msg.tx)}>view tx</Ext>}</div>}
    </div>
  );
}

function ClaimPanel({ v }: { v: RoundView }) {
  const s = useStore();
  const [claimable, setClaimable] = useState<bigint>(0n);
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const phase = phaseOf(v.r);

  useEffect(() => {
    if (!s.account) return;
    Promise.all([
      publicClient.readContract({ ...arena, functionName: "claimable", args: [BigInt(v.id), s.account] }),
      publicClient.readContract({ ...arena, functionName: "claimed", args: [BigInt(v.id), s.account] }),
    ]).then(([c, d]) => { setClaimable(c as bigint); setClaimed(d as boolean); }).catch(() => {});
  }, [s.account, v.id, v.r.status, busy]);

  if (phase === "expired") {
    return (
      <div className="panel stack" style={{ borderColor: "rgba(248,113,113,.4)" }}>
        <h3>⏰ The house missed its reveal deadline</h3>
        <p className="small muted" style={{ margin: 0 }}>Anyone can cancel this round. Every bettor then gets their stake back plus a share of the house's {fmtUsdc(v.r.bond)} USDC bond.</p>
        {s.account && (
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true); setErr(undefined);
            try { await write(s.account!, { ...arena, functionName: "cancel", args: [BigInt(v.id)] }); await refreshRound(v.id); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
          }}>Cancel round & unlock refunds</button>
        )}
        {err && <div className="notice err">{err}</div>}
      </div>
    );
  }
  if (!s.account || (claimable === 0n && !claimed)) return null;
  return (
    <div className="panel stack" style={{ borderColor: "rgba(52,211,153,.4)" }}>
      <div className="row between">
        <h3>{claimed ? "✓ Winnings claimed" : phase === "cancelled" ? "Refund + bond share ready" : "🎉 You called it"}</h3>
        <a className="link small" href={href(`receipt/${v.id}/${s.account}`)}>receipt →</a>
      </div>
      {!claimed && (
        <button className="btn primary block" disabled={busy} onClick={async () => {
          setBusy(true); setErr(undefined);
          try { await write(s.account as Address, { ...arena, functionName: "claim", args: [BigInt(v.id)] }); await refreshAccount(); setClaimed(true); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
        }}>{busy ? "Claiming…" : `Claim ${fmtUsdc(claimable)} USDC`}</button>
      )}
      {err && <div className="notice err">{err}</div>}
    </div>
  );
}

function SealPanel({ v }: { v: RoundView }) {
  const sealedAt = v.card?.sealedAt ? Math.floor(new Date(v.card.sealedAt).getTime() / 1000) : undefined;
  const lead = sealedAt ? Number(v.r.createdAt) - sealedAt : undefined;
  return (
    <div className="panel sealbox stack">
      <div className="row">
        <span className="sealicon">{v.r.status === 2 ? "🔓" : "🔒"}</span>
        <div>
          <h3>{v.r.status === 2 ? "Seal broken on Arc" : "The result is sealed"}</h3>
          <div className="small muted">
            {sealedAt ? <>Match played {new Date(sealedAt * 1000).toLocaleString()}{lead !== undefined && lead >= 0 ? `, ${lead < 120 ? `${lead}s` : `${Math.round(lead / 60)} min`} before betting opened` : ""}.</> : "Encrypted transcript stored on Walrus."}
          </div>
        </div>
      </div>
      <dl className="kv">
        <dt>Sealed transcript</dt>
        <dd><Ext href={blobUrl(v.r.sealedBlobId)}>{short(v.r.sealedBlobId, 8)}</Ext></dd>
        <dt>Public card</dt>
        <dd><Ext href={blobUrl(v.r.cardBlobId)}>{short(v.r.cardBlobId, 8)}</Ext></dd>
        {NETWORK === "arc" && <><dt>Walruscan</dt><dd><Ext href={WALRUSCAN_URL.replace("{id}", v.r.sealedBlobId)}>blob</Ext></dd></>}
        <dt>Commitment</dt>
        <dd title={v.r.commitment}>{short(v.r.commitment, 10)} <Copy text={v.r.commitment} /></dd>
        {v.r.status === 2 && <><dt>Revealed key</dt><dd title={v.r.key}>{short(v.r.key, 10)}</dd></>}
        <dt>House</dt>
        <dd><Ext href={explorerAddress(v.r.house)}>{short(v.r.house)}</Ext></dd>
        <dt>House bond</dt>
        <dd>{fmtUsdc(v.r.bond)} USDC</dd>
      </dl>
      <p className="tiny faint" style={{ margin: 0 }}>
        commitment = keccak256(outcome, key, sha256(transcript)). The house can't change the winner after you bet, and if it never reveals, its bond goes to bettors.
      </p>
    </div>
  );
}

function useVerification(v: RoundView) {
  const [state, setState] = useState<{ running: boolean; checks: Check[]; ok?: boolean; transcript?: Transcript; error?: string }>({ running: false, checks: [] });
  useEffect(() => {
    let dead = false;
    setState({ running: true, checks: [] });
    verifyRound({ publicClient: publicClient as never, arena: arena.address, roundId: BigInt(v.id), fetchBlob })
      .then((r) => !dead && setState({ running: false, checks: r.checks, ok: r.ok, transcript: r.transcript }))
      .catch((e) => !dead && setState({ running: false, checks: [], error: (e as Error).message }));
    return () => { dead = true; };
  }, [v.id, v.r.status]);
  return state;
}


function VerifyPanel({ v }: { v: RoundView }) {
  const st = useVerification(v);
  const sealed = v.r.status !== 2;
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>🔍 Verified in your browser</h3>
        <span className="badge walrus">Walrus</span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {sealed ? "Before the reveal we can already check that the sealed blob on Walrus is the one committed on Arc." : "We fetched the sealed blob from Walrus, decrypted it with the key revealed on Arc, and re-ran the referee on every move."}
      </p>
      {st.running && <div className="small muted pulse">Fetching blobs and checking…</div>}
      {st.error && <div className="notice err">{st.error}</div>}
      <ul className="checks">
        {st.checks.filter((c) => !(sealed && c.label === "Unsealed on Arc")).map((c, i) => (
          <li key={i} className={c.ok ? "ok" : "bad"} style={{ animationDelay: `${i * 60}ms` }}>
            <span className="ic">{c.ok ? "✓" : "✕"}</span>
            <span>{c.label}{c.detail && <span className="d">{c.detail}</span>}</span>
          </li>
        ))}
      </ul>
      {!st.running && !sealed && st.ok !== undefined && (
        <div className={`verdict ${st.ok ? "ok" : "bad"}`}>{st.ok ? "✅ Verified: sealed before betting, judged honestly." : "❌ Verification failed: don't trust this round."}</div>
      )}
      {sealed && !st.running && <div className="tiny faint">Full verification runs automatically after the reveal. You can also run <code>npm run verify -- {v.id}</code> yourself.</div>}
    </div>
  );
}

function ReplaySection({ v }: { v: RoundView }) {
  const st = useVerification(v);
  if (!st.transcript) return <div className="panel"><h2>Match replay</h2><p className="muted small pulse">Decrypting the transcript from Walrus…</p></div>;
  return (
    <div className="panel stack">
      <div className="row between">
        <h2>Match replay</h2>
        <span className="badge revealed">unsealed transcript</span>
      </div>
      <Replay t={st.transcript} />
    </div>
  );
}
