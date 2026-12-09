import { revealDue } from "../house.ts";
import { main } from "./args.ts";

main(async () => {
  const n = await revealDue();
  console.log(n ? `Revealed ${n} round(s).` : "Nothing to reveal yet.");
});
