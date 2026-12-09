import { bandFor, cellName, COLS, deepDiveInterval, GRID, parseCell, SYMBOL_NAMES, type Turn } from "@sealed-arena/shared";

/** Renders one fighter's board after `turns` (already sliced to the replay step). */
export function Board({ gameId, pub, secret, turns }: { gameId: string; pub: any; secret: any; turns: Turn[] }) {
  if (gameId === "deep-dive") return <NumberLine pub={pub} secret={secret} turns={turns} />;
  if (gameId === "codebreaker") return <Pegs secret={secret} turns={turns} />;
  if (gameId === "treasure-grid") return <Grid secret={secret} turns={turns} />;
  return null;
}

function NumberLine({ pub, secret, turns }: { pub: { min: number; max: number }; secret: { target: number }; turns: Turn[] }) {
  const span = pub.max - pub.min;
  const pct = (n: number) => `${((n - pub.min) / span) * 100}%`;
  const [lo, hi] = deepDiveInterval(pub, turns);
  return (
    <div className="numline">
      <div className="axis" />
      <div className="range" style={{ left: pct(lo), width: `calc(${pct(hi)} - ${pct(lo)})` }} />
      {turns.filter((t) => t.valid).map((t, i, arr) => (
        <div key={i} className={`tick${i === arr.length - 1 ? " last" : ""}`} style={{ left: pct(Number(t.move)) }} title={`${t.move}: ${t.feedbackText}`} />
      ))}
      <div className="target" style={{ left: pct(secret.target) }} title={`secret: ${secret.target}`}>🎯</div>
      <span className="lbl" style={{ left: 0 }}>{pub.min}</span>
      <span className="lbl" style={{ right: 0 }}>{pub.max}</span>
      <span className="lbl" style={{ left: pct(secret.target), transform: "translateX(-50%)", color: "var(--seal)" }}>{secret.target}</span>
    </div>
  );
}

const PEG: Record<string, string> = { R: "#ef4444", O: "#f97316", Y: "#facc15", G: "#22c55e", B: "#3b82f6", P: "#a855f7" };

function PegRow({ code, fb }: { code: string; fb?: { exact: number; near: number } | null }) {
  const letters = code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4).padEnd(4, "?").split("");
  return (
    <div className="pegrow">
      {letters.map((c, i) => <span key={i} className="peg" title={SYMBOL_NAMES[c] ?? c} style={{ background: PEG[c] ?? "var(--line2)" }} />)}
      {fb !== undefined && (
        <span className="pins">
          {Array.from({ length: 4 }, (_, i) => (
            <i key={i} className={`pin${fb && i < fb.exact ? " exact" : fb && i < fb.exact + fb.near ? " near" : ""}`} />
          ))}
        </span>
      )}
    </div>
  );
}

function Pegs({ secret, turns }: { secret: { code: string }; turns: Turn[] }) {
  return (
    <div className="pegs">
      <div className="row tiny faint" style={{ gap: 6 }}>secret <PegRow code={secret.code} /></div>
      {turns.map((t, i) => (
        <div key={i} className="row" style={{ gap: 6 }}>
          <span className="tiny faint mono" style={{ width: 14 }}>{i + 1}</span>
          {t.valid ? <PegRow code={t.move} fb={t.feedback as { exact: number; near: number }} /> : <span className="tiny" style={{ color: "var(--bad)" }}>invalid: “{t.move}”</span>}
        </div>
      ))}
    </div>
  );
}

function Grid({ secret, turns }: { secret: { col: number; row: number }; turns: Turn[] }) {
  const probes = new Map<string, string>();
  turns.forEach((t) => {
    const c = t.valid ? parseCell(t.move) : null;
    if (c) probes.set(cellName(c), (t.feedback as { band: string }).band);
  });
  const rows = [];
  for (let row = GRID - 1; row >= 0; row--) {
    rows.push(<span key={`r${row}`} className="ax">{row + 1}</span>);
    for (let col = 0; col < GRID; col++) {
      const name = cellName({ col, row });
      const band = probes.get(name);
      const gem = secret.col === col && secret.row === row;
      const d = Math.abs(secret.col - col) + Math.abs(secret.row - row);
      rows.push(
        <span key={name} className={`cell${band ? ` band-${band}` : ""}${gem ? " gem" : ""}`} title={`${name}${band ? `: ${band}` : ""} (true band ${bandFor(d)})`}>
          {gem ? "💎" : band ? "•" : ""}
        </span>,
      );
    }
  }
  return (
    <div className="board">
      {rows}
      <span />
      {COLS.split("").map((c) => <span key={c} className="ax">{c}</span>)}
    </div>
  );
}
