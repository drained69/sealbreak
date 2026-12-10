import type { RoundCard } from "@sealbreak/shared";

export function RulesPanel({ card }: { card: RoundCard }) {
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
