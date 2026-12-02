import { spawn } from "node:child_process";
import { createPasswordHash } from "../src/lib/learning-session";

// Supply through secure stdin; never pass the password or hash as CLI arguments.
let input = "";
for await (const chunk of process.stdin) {
  input += chunk.toString();
  if (input.includes("\n")) break;
  if (input.length > 130) throw new Error("Input too long");
}
const hash = createPasswordHash(input.replace(/\r?\n$/, ""));
input = "";
const child = spawn("pnpm dlx vercel@latest env add LEARNING_PASSWORD_HASH --environment production --sensitive --force --yes", {
  shell: true, stdio: ["pipe", "pipe", "pipe"], windowsHide: true,
});
// Do not forward CLI output: secrets must not be echoed by a downstream tool.
child.stdout.resume();
child.stderr.resume();
child.stdin.end(hash);
child.on("error", () => { console.error("Could not start Vercel CLI"); process.exitCode = 1; });
child.on("exit", code => {
  console.log(code === 0 ? "Production learning secret configured. Redeploy to apply." : "Secret configuration failed. Check Vercel CLI authentication and project link.");
  process.exitCode = code ?? 1;
});
