// Says which keys in .env are set and look right. Never prints a value.
const rules = {
  NEXT_PUBLIC_SUPABASE_URL: /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: /^sb_publishable_\S+$/,
  SUPABASE_SECRET_KEY: /^sb_secret_\S+$/,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: /^pk_(test|live)_\S+$/,
  CLERK_SECRET_KEY: /^sk_(test|live)_\S+$/,
  RAZORPAY_KEY_ID: /^rzp_(test|live)_\S+$/,
  RAZORPAY_KEY_SECRET: /^\S{16,}$/,
  RAZORPAY_WEBHOOK_SECRET: /^\S{16,}$/,
  GITHUB_TOKEN: /^(github_pat_|ghp_)\S+$/,
};
const optional = new Set(["GITHUB_TOKEN", "RAZORPAY_WEBHOOK_SECRET"]);
let bad = 0;
for (const [name, ok] of Object.entries(rules)) {
  const v = process.env[name];
  const state = !v ? (optional.has(name) ? "empty (optional)" : "MISSING") : ok.test(v) ? "ok" : "set, but does not look right";
  if (state === "MISSING" || state.startsWith("set,")) bad++;
  console.log(`${name.padEnd(38)} ${state}`);
}
process.exitCode = bad ? 1 : 0;
