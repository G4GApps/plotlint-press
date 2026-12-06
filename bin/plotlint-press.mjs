#!/usr/bin/env node

import { runCli } from "../src/cli/index.mjs";

const code = await runCli(process.argv.slice(2));
process.exitCode = code;
