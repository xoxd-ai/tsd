#!/usr/bin/env node
import process from 'node:process';
import { runDraft } from "./draft.js";
const [command, ...rest] = process.argv.slice(2);
if (command !== 'draft') {
    process.stderr.write('usage: tsd draft [options]   (tsd draft --help)\n');
    process.exit(command === undefined || command === '--help' || command === '-h' ? 0 : 2);
}
const code = await runDraft(rest, {
    cwd: process.cwd(),
    env: process.env,
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
});
process.exit(code);
