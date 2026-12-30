import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorsIn } from '../lib/logged.mjs';

const line = (more) => JSON.stringify({ level: 'error', time: '2026-12-30T15:00:00.000Z', ...more });

test('the reason of the database stands first, and the statement is short', () => {
  const statement = `Failed query: update "receipts" set ${'"read_at" = $1, '.repeat(60)}`;
  const [said] = errorsIn([
    line({
      message: 'A request failed', route: '/v1/conversations/:id/read',
      err: {
        type: 'DrizzleQueryError', message: statement, stack: '    at run (/app/node_modules/drizzle/src/session.js:9:1)\n    at advance (/app/src/modules/chat/marks.ts:88:5)',
        cause: { type: 'error', message: 'deadlock detected', code: '40P01', stack: '    at parse (/app/node_modules/pg/parser.js:1:1)' },
      },
    }),
  ]);
  const [reason, query, where] = said.split('\n  ');
  assert.equal(reason, 'deadlock detected (40P01)');
  assert.match(query, /^Failed query: update "receipts"/);
  assert.ok(query.length < 170);
  assert.equal(where, 'A request failed /v1/conversations/:id/read at modules/chat/marks.ts:88');
});

test('only errors count, and what is no error object is quoted as it is', () => {
  const plain = line({ message: 'The mail did not go out' });
  assert.deepEqual(errorsIn(['{"level":"info","message":"request"}', plain, 'x"level":"error"x']), [plain, 'x"level":"error"x']);
});
