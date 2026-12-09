import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { createCollection, createPublication, KeypairAdapter, morseConfig, StorageMode } from "@arcadiasystems/morse-sdk";
import { assertWalrusNetworkAllowed, config } from "../config.ts";
import { main } from "./args.ts";

/** One-time: create the house's Morse publication + collection that every match is filed under. */
main(async () => {
  assertWalrusNetworkAllowed();
  const cfg = morseConfig({ network: config.walrusNetwork });
  const client = new SuiGrpcClient({ network: config.walrusNetwork, baseUrl: cfg.rpcUrl });
  const keypair = Ed25519Keypair.fromSecretKey(config.morse.suiPrivateKey);
  const adapter = new KeypairAdapter(keypair, client);
  console.log(`Walrus/Sui ${config.walrusNetwork} · Sui address: ${keypair.toSuiAddress()}`);

  const pub = await createPublication(adapter, cfg, { name: "Sealed Arena", slug: `sealed-arena-${Date.now().toString(36)}` });
  console.log(`✔ publication ${pub.publicationId}`);
  await createCollection(adapter, cfg, {
    publicationId: pub.publicationId,
    publisherCapId: pub.publisherCapId,
    name: config.morse.collection,
    storageMode: StorageMode.Blob,
  });
  console.log(`✔ collection "${config.morse.collection}"\n\nAdd to .env:\n`);
  console.log(`MORSE_PUBLICATION_ID=${pub.publicationId}`);
  console.log(`MORSE_PUBLISHER_CAP_ID=${pub.publisherCapId}`);
  console.log(`# owner cap (keep safe): ${pub.ownerCapId}`);
});
