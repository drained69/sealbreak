import { computeRatings } from "@sealbreak/shared";
import { phaseOf, useStore } from "../../lib/store";
import { favourite, outcomeStats } from "../../lib/market";
import { fmtUsdc, short } from "../../lib/format";
import { href } from "../../app/router";
import { ARENA_ADDRESS, explorerAddress } from "../../config";
import { Avatar, Countdown, Ext } from "../../ui/primitives";
import { useMatches } from "../fighters/FightersPage";

/** Home-page snapshot: the biggest markets and the fighter table, each linking to its full section. */
export function Pulse() {
  const s = useStore();
  const ratings = computeRatings(useMatches()).slice(0, 4);
  const markets = [...s.rounds.values()]
    .filter((v) => ["betting", "unsealing"].includes(phaseOf(v.r)))
    .sort((a, b) => (b.r.totalPool > a.r.totalPool ? 1 : b.r.totalPool < a.r.totalPool ? -1 : 0))
    .slice(0, 4);
  return (
    <div className="pulse">
      <div className="panel stack">
        <div className="row between"><h3>Biggest open markets</h3><a className="link small" href={href("markets")}>All markets →</a></div>
        {markets.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No open markets right now.</p> : (
          <ul className="pulselist">
            {markets.map((v) => {
              const fav = favourite(outcomeStats(v));
              return (
                <li key={v.id}>
                  <a href={href(`markets/${v.id}`)}>
                    <span className="avatars">{v.card?.fighters.map((f) => <Avatar key={f.id} f={f} />)}</span>
                    <span className="grow">
                      <b>{v.card ? v.card.fighters.map((f) => f.name).join(" vs ") : `Market #${v.id}`}</b>
                      <span className="tiny faint">{fav ? `${fav.label} favoured, ${(fav.implied * 100).toFixed(0)}%` : "no bets yet"} · {phaseOf(v.r) === "betting" ? <Countdown to={Number(v.r.bettingEndsAt)} prefix="closes in " /> : "unsealing"}</span>
                    </span>
                    <span className="mono">{fmtUsdc(v.r.totalPool)} <span className="tiny faint">USDC</span></span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="panel stack">
        <div className="row between"><h3>Fighter standings</h3><a className="link small" href={href("fighters")}>Full table →</a></div>
        {ratings.length === 0 ? <p className="small muted" style={{ margin: 0 }}>Ratings appear after the first round is unsealed.</p> : (
          <ul className="pulselist">
            {ratings.map((f, i) => (
              <li key={f.id}>
                <a href={href(`fighters/${f.id}`)}>
                  <span className="rank mono">{i + 1}</span>
                  <Avatar f={f} />
                  <span className="grow"><b>{f.name}</b><span className="tiny faint">{f.wins}W {f.draws}D {f.matches - f.wins - f.draws}L · {f.matches ? Math.round((f.wins / f.matches) * 100) : 0}% wins</span></span>
                  <span className="mono"><b>{Math.round(f.rating)}</b></span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="trust">
        <div><span className="badge arc">Arc</span><p>Holds the money and the rules: bets, payouts, the house bond, and the block hash that picks the deciding match.</p><Ext href={explorerAddress(ARENA_ADDRESS)}>Contract {short(ARENA_ADDRESS)}</Ext></div>
        <div><span className="badge walrus">Walrus</span><p>Holds the evidence: every match, sealed before betting opens, plus the cards and the fighters' memories.</p><a className="link" href={href("walrus")}>Stored blobs →</a></div>
        <div><span className="badge betting">Your browser</span><p>Checks both: re-encodes every Walrus blob, decrypts the bundle with the key from Arc and re-runs every move.</p><a className="link" href={href("how")}>How it works →</a></div>
      </div>
    </div>
  );
}
