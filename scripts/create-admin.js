#!/usr/bin/env node
/**
 * Provision the first hiring admin. No public registration route exists.
 *
 * Usage:
 *   node scripts/create-admin.js --username hireadmin --password "StrongPass!"
 */
const { ready, createAdmin, findAdminByUsername, countAdmins } = require("../db");
const { hashPassword } = require("../lib/auth");

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--username") out.username = argv[++i];
    else if (a === "--password") out.password = argv[++i];
    else if (a === "--force") out.force = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.username || !args.password) {
    console.error(
      "Usage: node scripts/create-admin.js --username <name> --password <pass>"
    );
    process.exit(1);
  }
  if (args.password.length < 10) {
    console.error("Password must be at least 10 characters.");
    process.exit(1);
  }

  await ready;
  const existing = await findAdminByUsername(args.username);
  if (existing) {
    console.error("Admin username already exists.");
    process.exit(1);
  }
  const total = await countAdmins();
  if (total > 0 && !args.force) {
    console.log(
      `Note: ${total} admin(s) already exist. Creating an additional staff account.`
    );
  }

  const passwordHash = await hashPassword(args.password);
  const admin = await createAdmin({
    username: args.username,
    passwordHash,
  });
  console.log(`Created hiring admin: ${admin.username} (${admin.id})`);
  console.log("Sign in at /admin/login — do not commit passwords.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to create admin:", err.message);
  process.exit(1);
});
