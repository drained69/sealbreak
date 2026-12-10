import { useEffect, useState } from "react";
import type { Address } from "viem";
import type { RoundCard } from "@sealbreak/shared";
import { arena, errorMessage, payAndCall, publicClient, write } from "../lib/chain";
import { phaseOf, refreshAccount, refreshRound, useStore, type RoundView } from "../lib/store";
import { useVerification } from "../lib/verify";
import { placePracticeBet, setPractice, usePractice } from "../lib/practice";
import { fmtUsdc, parseUsdc, payoutMultiple, short } from "../lib/format";
import { blobUrl, explorerAddress, explorerTx, IS_ARC, USDC_LABEL, WALRUSCAN_URL } from "../config";
import { href } from "../lib/router";
import { Avatar, Countdown, Copy, DRAW_STYLE, Ext, PhaseBadge } from "../components/bits";
import { Replay } from "../replay/Replay";
import { JournalPanel } from "../components/Journal";
import { WalrusBlobList, type StoredBlob } from "../components/WalrusProof";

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
            <span className="muted small">Round #{id}{card ? ` · ${card.matches.length} sealed match${card.matches.length === 1 ? "" : "es"} ${card.matches.map((m) => m.game.emoji).join("")}` : ""}</span>
          </div>
          <h1>{card ? card.fighters.map((f) => f.name).join(" vs ") : "Round"}</h1>
          {card && (
            <p className="muted" style={{ margin: "6px 0 0" }}>
              {card.matches.length > 1
                ? `${card.matches.length} matches already played and sealed. After betting closes, an Arc block hash picks the one that counts.`
                : card.matches[0]!.game.tagline}
            </p>
          )}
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
          {card && <MatchesPanel v={v} card={card} />}
          {card && <CoachingPanel v={v} card={card} />}
          {card && <JournalPanel fighters={card.fighters} />}
          {card && <RulesPanel card={card} />}
        </div>
        <div className="stack">
          <ClaimPanel v={v} />
          {v.r.numMatches > 1 && <PickPanel v={v} />}
          <SealPanel v={v} />
          <VerifyPanel v={v} />
          <WalrusPanel v={v} />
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
  const practice = usePractice();
  const play = practice.on;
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
  const tooSmall = !play && s.minBet !== undefined && amt < s.minBet;
  const tooBig = !play && !!s.maxBet && amt > s.maxBet;
  const insufficient = play ? amt > practice.balance : s.balance !== undefined && amt > s.balance;
  const myPractice = practice.bets.filter((b) => b.roundId === v.id);
  const projected = sel === null || amt === 0n ? null
    : (Number(amt) * (Number(total + amt) * (1 - v.r.feeBps / 10_000))) / Number((v.pools[sel] ?? 0n) + amt);

  const place = async () => {
    if (sel === null) return;
    setMsg(undefined);
    if (play) {
      try {
        placePracticeBet(v.id, sel, amt);
        setMsg({ ok: true, text: `Practice bet placed: ${amount} play USDC on ${card.outcomes[sel]}. It settles from the real result when this round unseals.` });
      } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
      return;
    }
    if (!s.account) return;
    try {
      setBusy("Placing bet…");
      const tx = await payAndCall(s.account, amt, "bet", [BigInt(v.id), sel, amt], s.allowance);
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
        <span className="muted small">pool {fmtUsdc(total)} USDC · fee {(v.r.feeBps / 100).toFixed(1)}%{s.maxBet ? ` · max bet ${fmtUsdc(s.maxBet)}` : ""}</span>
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
                  {coachTotal(card, i) > 0n && <> · 📣 {fmtUsdc(coachTotal(card, i))} from coaches</>}
                  {mine > 0n && <b style={{ color: "var(--seal)" }}> · you: {fmtUsdc(mine)}</b>}
                  {myPractice.some((b) => b.outcome === i) && <b style={{ color: "var(--arc)" }}> · 🎮 practice: {fmtUsdc(myPractice.filter((b) => b.outcome === i).reduce((a, b) => a + b.amount, 0n))}</b>}
                </div>
              </div>
              {v.r.status === 2
                ? <div className="mult">{won && mult ? `${mult.toFixed(2)}×` : "-"}<small>{won ? (mult ? "paid out" : "nobody backed it") : "lost"}</small></div>
                : <div className="mult">{mult ? `${mult.toFixed(2)}×` : "-"}<small>{mult ? "current payout" : "no bets yet"}</small></div>}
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
              {["1", "5", "10", "25", "100"].filter((x) => play || !s.maxBet || parseUsdc(x) <= s.maxBet).map((x) => <button key={x} className="btn small" onClick={() => setAmount(x)}>{x}</button>)}
            </div>
            {projected !== null && <span className="small muted">if it wins: <b style={{ color: "var(--good)" }}>≈{(projected / 1e6).toFixed(2)} USDC</b></span>}
          </div>
          {!s.account && !play ? (
            <div className="notice">
              Connect a wallet or tap "Play without a wallet" to bet. {IS_ARC ? `You'll need ${USDC_LABEL} (it's also the network fee).` : ""}{" "}
              Or <button className="link" style={{ background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit" }} onClick={() => setPractice(true)}>try it with play money first</button>.
            </div>
          ) : (
            <button className={`btn block ${play ? "practice" : "primary"}`} disabled={sel === null || amt === 0n || tooSmall || tooBig || insufficient || (!play && s.paused) || !!busy} onClick={place}>
              {busy ?? (sel === null ? "Choose who wins" : (!play && s.paused) ? "Paused: new bets are off for now" : tooSmall ? `Minimum bet is ${fmtUsdc(s.minBet!)} USDC` : tooBig ? `Maximum bet is ${fmtUsdc(s.maxBet!)} USDC` : insufficient ? (play ? "Not enough play money" : "Not enough USDC")
                : play ? `🎮 Practice bet ${amount} on ${card.outcomes[sel]}` : `Bet ${amount} USDC on ${card.outcomes[sel]}`)}
            </button>
          )}
          {play && <p className="tiny" style={{ margin: 0, color: "var(--arc)" }}>Practice mode: play money only, nothing is sent to Arc. Switch it off at the top to bet real USDC.</p>}
          <p className="tiny faint" style={{ margin: 0 }}>
            Every match already happened. {card.matches.length > 1 ? `All ${card.matches.length} were` : "It was"} sealed on Walrus {card.sealedAt ? `at ${new Date(card.sealedAt).toLocaleString()}` : ""}, before this market opened.{card.matches.length > 1 ? " Which one decides the market is picked by an Arc block hash after betting closes, so nobody, not even the house, knows the deciding result now." : ""} Odds move as people bet; winners split the pool pro-rata when the round unseals.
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
  // Settled as a void, or nobody backed the winner: everyone gets their stake back.
  const refund = v.r.status === 2 && (v.r.outcome === 255 || (v.pools[v.r.outcome] ?? 0n) === 0n);
  return (
    <div className="panel stack" style={{ borderColor: "rgba(52,211,153,.4)" }}>
      {refund && !claimed && <p className="small muted" style={{ margin: 0 }}>{v.r.outcome === 255 ? "This round was voided." : `Nobody backed ${v.card?.outcomes[v.r.outcome] ?? "the winner"}, so every stake is returned in full and the house takes no fee.`}</p>}
      <div className="row between">
        <h3>{claimed ? "✓ Claimed" : phase === "cancelled" ? "Refund + bond share ready" : refund ? "Full refund ready" : "🎉 You called it"}</h3>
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
          <h3>{v.r.status === 2 ? "Seal broken on Arc" : v.r.numMatches > 1 ? "The results are sealed" : "The result is sealed"}</h3>
          <div className="small muted">
            {sealedAt ? <>{v.r.numMatches > 1 ? `${v.r.numMatches} matches` : "Match"} played {new Date(sealedAt * 1000).toLocaleString()}{lead !== undefined && lead >= 0 ? `, ${lead < 120 ? `${lead}s` : `${Math.round(lead / 60)} min`} before betting opened` : ""}.</> : "Encrypted bundle stored on Walrus."}
          </div>
        </div>
      </div>
      <dl className="kv">
        <dt>Sealed bundle</dt>
        <dd><Ext href={blobUrl(v.r.sealedBlobId)}>{short(v.r.sealedBlobId, 8)}</Ext></dd>
        <dt>Public card</dt>
        <dd><Ext href={blobUrl(v.r.cardBlobId)}>{short(v.r.cardBlobId, 8)}</Ext></dd>
        {IS_ARC && <><dt>Walruscan</dt><dd><Ext href={WALRUSCAN_URL.replace("{id}", v.r.sealedBlobId)}>blob</Ext></dd></>}
        <dt>Commitment</dt>
        <dd title={v.r.commitment}>{short(v.r.commitment, 10)} <Copy text={v.r.commitment} /></dd>
        {v.r.status === 2 && <><dt>Revealed key</dt><dd title={v.r.key}>{short(v.r.key, 10)}</dd></>}
        <dt>House</dt>
        <dd><Ext href={explorerAddress(v.r.house)}>{short(v.r.house)}</Ext></dd>
        <dt>House bond</dt>
        <dd>{fmtUsdc(v.r.bond)} USDC</dd>
      </dl>
      <p className="tiny faint" style={{ margin: 0 }}>
        commitment = keccak256(every match outcome, key, sha256(bundle)). The house can't change any result after you bet, and if it never reveals, its bond goes to bettors and coaches.
      </p>
    </div>
  );
}

function VerifyPanel({ v }: { v: RoundView }) {
  const st = useVerification(v.id, v.r.status, v.r.picked);
  const sealed = v.r.status !== 2;
  const [proof, setProof] = useState(false);
  const shown = st.checks.filter((c) => !(sealed && c.label === "Unsealed on Arc"));
  const passed = shown.filter((c) => c.ok).length;
  const allOk = !st.running && !st.error && shown.length > 0 && passed === shown.length;
  const summary = st.running ? null
    : !allOk ? { cls: "bad", head: "⚠️ Something doesn't add up", text: "At least one check failed. Don't bet on this round until it's explained." }
    : sealed ? { cls: "ok", head: "🔒 Fair so far", text: "The results were locked away on Walrus before betting opened, and Arc holds a fingerprint of them, so nobody can change them now." }
    : { cls: "ok", head: "✅ Fair and verified", text: "Your browser just re-checked everything: the results were locked before anyone bet, Arc picked the deciding match at random, and every move followed the rules." };
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>Is this round fair?</h3>
        <span className="badge walrus">checked in your browser</span>
      </div>
      {st.running && <div className="small muted pulse">Checking the sealed results on Walrus against Arc…</div>}
      {summary && (
        <div className={`fairbox ${summary.cls}`}>
          <b>{summary.head}</b>
          <span className="small">{summary.text}</span>
        </div>
      )}
      {st.error && <div className="notice err">{st.error}</div>}
      <button className="btn small ghost" style={{ alignSelf: "flex-start" }} onClick={() => setProof(!proof)}>
        {proof ? "Hide proof" : `See proof (${passed}/${shown.length} checks passed)`}
      </button>
      {proof && <p className="small muted" style={{ margin: 0 }}>
        {sealed ? "Before the reveal we can already check that the sealed blob on Walrus is the one committed on Arc." : "We fetched the sealed bundle from Walrus, decrypted it with the key revealed on Arc, checked the block-hash pick, and re-ran the referee on every move of every match."}
      </p>}
      {proof && <ul className="checks">
        {st.checks.filter((c) => !(sealed && c.label === "Unsealed on Arc")).map((c, i) => (
          <li key={i} className={c.ok ? "ok" : "bad"} style={{ animationDelay: `${i * 60}ms` }}>
            <span className="ic">{c.ok ? "✓" : "✕"}</span>
            <span>{c.label}{c.detail && <span className="d">{c.detail}</span>}</span>
          </li>
        ))}
      </ul>}
      {proof && sealed && !st.running && <div className="tiny faint">Full verification runs automatically after the reveal. You can also run <code>npm run verify -- {v.id}</code> yourself.</div>}
    </div>
  );
}

const coachTotal = (card: RoundCard, outcome: number) =>
  card.coaching.filter((c) => card.fighters[outcome]?.id === c.fighterId).reduce((a, c) => a + BigInt(c.amount), 0n);

/** The sealed matches: what's in the bundle before the reveal, every result and a replay after. */
function MatchesPanel({ v, card }: { v: RoundView; card: RoundCard }) {
  const st = useVerification(v.id, v.r.status, v.r.picked);
  const revealed = v.r.status === 2;
  const counted = revealed || v.r.picked ? v.r.pick : undefined;
  const [sel, setSel] = useState<number>();
  const shown = sel ?? counted ?? 0;
  const bundle = revealed ? st.bundle : undefined;
  const t = bundle?.matches[shown];
  const name = (o: number | undefined) => (o === undefined ? "" : card.outcomes[o] ?? (o === 255 ? "Void" : `#${o}`));

  return (
    <div className="panel stack">
      <div className="row between">
        <h2>{card.matches.length > 1 ? `${card.matches.length} sealed matches` : "The match"}</h2>
        {revealed ? <span className="badge revealed">unsealed bundle</span> : <span className="badge">🔒 results hidden</span>}
      </div>
      {card.matches.length > 1 && (
        <div className="matchstrip">
          {card.matches.map((m, i) => {
            const o = v.matchOutcomes?.[i];
            const f = o !== undefined ? card.fighters[o] : undefined;
            return (
              <button key={i} className={`matchchip${i === shown && revealed ? " sel" : ""}${i === counted ? " counted" : ""}`} disabled={!revealed} onClick={() => setSel(i)}>
                <span className="tiny faint">{i === counted ? "★ " : ""}Match {i + 1}</span>
                <span>{m.game.emoji} {m.game.name}</span>
                <span className="small">{o === undefined ? <span className="faint">🔒 sealed</span> : <>{f ? `${f.emoji} ` : "🤝 "}<b>{name(o)}</b></>}</span>
              </button>
            );
          })}
        </div>
      )}
      {!revealed && (
        <p className="small muted" style={{ margin: 0 }}>
          {card.matches.length > 1
            ? v.r.picked
              ? `Arc picked match ${v.r.pick + 1}. Its result unlocks when the house publishes the key.`
              : "The house knows how every match went, but not which one will count: that's decided by an Arc block hash after betting closes. Results and replays unlock at the reveal."
            : "Results and the replay unlock at the reveal."}
        </p>
      )}
      {revealed && !bundle && <p className="muted small pulse" style={{ margin: 0 }}>Decrypting the bundle from Walrus…</p>}
      {t && (
        <>
          {card.matches.length > 1 && (
            <div className="row between small">
              <b>{t.game.name}{shown === counted ? " · the match that counted" : " · didn't count"}</b>
              <span className="muted">{tally(card, v.matchOutcomes ?? [])}</span>
            </div>
          )}
          <Replay key={shown} t={t} />
        </>
      )}
    </div>
  );
}

function tally(card: RoundCard, outcomes: number[]) {
  const wins = card.outcomes.map((label, i) => [label, outcomes.filter((o) => o === i).length] as const).filter(([, n]) => n > 0);
  return wins.map(([l, n]) => `${l} ${n}`).join(" · ");
}

/** Anyone can trigger the random pick once betting closes, so it never depends on the house showing up. */
function PickPanel({ v }: { v: RoundView }) {
  const s = useStore();
  const phase = phaseOf(v.r);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [head, setHead] = useState<bigint>();
  useEffect(() => {
    if (phase !== "unsealing" || v.r.picked || v.r.drawBlock === 0n) return;
    publicClient.getBlockNumber({ cacheTime: 0 }).then(setHead).catch(() => {});
  }, [phase, v.r.picked, v.r.drawBlock, s.tick]);
  const expired = head !== undefined && v.r.drawBlock > 0n && head > v.r.drawBlock + 256n;

  const pick = async () => {
    if (!s.account) return;
    setBusy(true); setErr(undefined);
    try { await write(s.account, { ...arena, functionName: "draw", args: [BigInt(v.id)] }); await refreshRound(v.id); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="panel stack">
      <h3>🎲 Which match counts?</h3>
      {v.r.picked ? (
        <p className="small muted" style={{ margin: 0 }}>
          <b style={{ color: "var(--text)" }}>Match {v.r.pick + 1} of {v.r.numMatches}</b>, picked by the hash of Arc block #{String(v.r.drawBlock)}, mined after betting closed.
        </p>
      ) : phase === "betting" ? (
        <p className="small muted" style={{ margin: 0 }}>Decided after betting closes by the hash of a future Arc block. Nobody can know it yet.</p>
      ) : v.r.status === 1 ? (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            {v.r.drawBlock === 0n
              ? "Betting is closed. Anyone can start the pick: it uses the hash of the next Arc block."
              : expired
                ? "The pick expired before anyone read it. There are no re-rolls, so this round can only be cancelled (bond to bettors)."
                : `Waiting on Arc block #${String(v.r.drawBlock)}. The house's reveal reads it; anyone can also lock it in.`}
          </p>
          {s.account && !expired && (
            <button className="btn" disabled={busy} onClick={pick}>{busy ? "Sending…" : v.r.drawBlock === 0n ? "Start the pick" : "Lock in the pick"}</button>
          )}
          {err && <div className="notice err">{err}</div>}
        </>
      ) : <p className="small muted" style={{ margin: 0 }}>No pick: the round was cancelled.</p>}
    </div>
  );
}

function CoachingPanel({ v, card }: { v: RoundView; card: RoundCard }) {
  if (!card.coaching.length) {
    return (
      <div className="panel">
        <div className="row between"><h3>📣 Coaching</h3><a className="link small" href={href("fighters")}>coach a fighter →</a></div>
        <p className="small muted" style={{ marginBottom: 0 }}>No coaches backed these fighters before they played. Tip a fighter on its page: your tip is fed to it before its next round, and your stake rides on it there.</p>
      </div>
    );
  }
  const counted = v.r.status === 2 ? v.r.outcome : undefined;
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>📣 What the coaches told them</h3>
        <span className="muted small">winning coaches share {v.r.coachShareBps / 100}% of the house fee</span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Fans staked USDC behind these tips before the matches were played. Every fighter read its tips in every sealed match, and each stake is a bet on that fighter in this round.</p>
      {card.fighters.map((f, i) => {
        const tips = card.coaching.filter((c) => c.fighterId === f.id);
        if (!tips.length) return null;
        return (
          <div key={f.id}>
            <div className="row"><Avatar f={f} /> <b>{f.name}</b>{counted === i && <span className="crown">♛</span>}</div>
            <ul className="tips">
              {tips.map((c) => (
                <li key={c.tipId}><span>“{c.text}”</span><span className="tiny faint">{fmtUsdc(BigInt(c.amount))} USDC · {short(c.coach)}</span></li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function RulesPanel({ card }: { card: RoundCard }) {
  const games = [...new Map(card.matches.map((m) => [m.game.id, m])).values()];
  return (
    <div className="panel stack">
      <h3>📜 Rules the fighters played under</h3>
      {games.map((m) => (
        <div key={m.game.id}>
          <b className="small">{m.game.emoji} {m.game.name}</b>
          <p className="muted small" style={{ margin: "4px 0 0" }}>{m.rules}</p>
        </div>
      ))}
    </div>
  );
}

/** Every Walrus blob this round depends on, each re-checked in the browser against its blob ID. */
export function roundBlobs(v: RoundView): StoredBlob[] {
  const net = v.card?.storage?.network;
  const blobs: StoredBlob[] = [
    { label: "Round card", what: "the public line-up and rules", blobId: v.r.cardBlobId, network: net },
    { label: "Sealed bundle", what: "every match, encrypted until the reveal", blobId: v.r.sealedBlobId, refs: v.card?.storage?.sealed, network: net },
  ];
  for (const f of v.card?.fighters ?? [])
    if (f.journalBlobId) blobs.push({ label: `${f.emoji} ${f.name}'s journal`, what: "the memory it read before playing", blobId: f.journalBlobId, network: net });
  return blobs;
}

function WalrusPanel({ v }: { v: RoundView }) {
  const [run, setRun] = useState(false);
  const blobs = roundBlobs(v);
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>📦 Stored on Walrus</h3>
        <a className="link small" href={href("walrus")}>All blobs →</a>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Arc holds the money and the commitment. Walrus holds the evidence: the card, the sealed matches and each fighter's memory.
        A Walrus blob ID is a fingerprint of the bytes, so your browser can re-encode what it downloads and check it, without trusting the server it came from.
      </p>
      {run ? <WalrusBlobList blobs={blobs} /> : <button className="btn small" onClick={() => setRun(true)}>Check {blobs.length} blobs in my browser</button>}
    </div>
  );
}
