import { writeFileSync } from 'node:fs';
import { contractFile } from '../src/testing/contract.ts';

// Writes docs/api/contract.json: every call of the server, with what it takes and what it answers.
writeFileSync(contractFile.path, await contractFile.fresh());
process.stdout.write(`written: ${contractFile.path}\n`);
