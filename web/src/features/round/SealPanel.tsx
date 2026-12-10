import { type RoundView } from "../../lib/store";
import { fmtUsdc, short } from "../../lib/format";
import { blobUrl, explorerAddress, IS_ARC, WALRUSCAN_URL } from "../../config";
import { Copy, Ext } from "../../ui/primitives";

export function SealPanel({ v }: { v: RoundView }) {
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
