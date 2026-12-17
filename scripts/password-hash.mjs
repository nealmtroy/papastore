import { createInterface } from "node:readline";
import { randomBytes, scryptSync } from "node:crypto";

const terminal = createInterface({ input: process.stdin, terminal: false, crlfDelay: Infinity });
if (process.stdin.isTTY) {
  process.stderr.write("Enter a strong password, then press Enter (input visible): ");
}
const [password] = await new Promise((resolve) => terminal.once("line", (line) => {
  terminal.close();
  resolve([line]);
}));
if (password.length < 12) throw new Error("Use a password at least 12 characters long.");
const salt = randomBytes(16).toString("hex");
console.log("PAPASTORE_PASSWORD_HASH=" + salt + ":" + scryptSync(password, salt, 64).toString("hex"));
console.log("PAPASTORE_SESSION_SECRET=" + randomBytes(32).toString("hex"));
