/**
 * A stable, friendly name for a wallet address ("Amber Otter 3f"), shown instead of the raw hex.
 * Same address, same name, on every device. It is a display convenience, not anonymity: the
 * address itself is public on Arc and one click away.
 */
const ADJ = ["Amber", "Azure", "Bold", "Brisk", "Calm", "Cedar", "Coral", "Crisp", "Dusky", "Eager", "Fern", "Frost", "Gentle", "Gilded", "Hazel", "Indigo", "Ivory", "Jade", "Keen", "Lucky", "Lunar", "Maple", "Mellow", "Misty", "Noble", "Ochre", "Olive", "Pearl", "Plum", "Quiet", "Rapid", "Rosy", "Rustic", "Sage", "Scarlet", "Silent", "Silver", "Slate", "Solar", "Steady", "Swift", "Tawny", "Teal", "Tidal", "Umber", "Velvet", "Vivid", "Warm", "Wild", "Witty", "Zesty", "Sunny", "Stormy", "Sandy", "Rainy", "Polar", "Mossy", "Lively", "Humble", "Golden", "Frosty", "Dapper", "Clever", "Brave"];
const NOUN = ["Otter", "Falcon", "Badger", "Heron", "Lynx", "Marten", "Puffin", "Raven", "Walrus", "Wren", "Bison", "Crane", "Dingo", "Egret", "Ferret", "Gecko", "Hare", "Ibis", "Jackal", "Koala", "Lemur", "Moose", "Newt", "Ocelot", "Panda", "Quail", "Robin", "Seal", "Tapir", "Urchin", "Vole", "Whale", "Yak", "Zebra", "Beaver", "Cobra", "Dove", "Elk", "Finch", "Gull", "Hornet", "Iguana", "Kestrel", "Llama", "Magpie", "Narwhal", "Orca", "Pelican", "Quokka", "Reindeer", "Stoat", "Toucan", "Viper", "Wombat", "Alpaca", "Bear", "Cougar", "Dolphin", "Eagle", "Fox", "Gazelle", "Hawk", "Kiwi", "Owl"];

export function pseudonym(address: string): string {
  const hex = address.toLowerCase().replace(/^0x/, "");
  let h = 2166136261;
  for (let i = 0; i < hex.length; i++) h = Math.imul(h ^ hex.charCodeAt(i), 16777619) >>> 0;
  return `${ADJ[h % ADJ.length]} ${NOUN[(h >>> 8) % NOUN.length]} ${hex.slice(-2)}`;
}
