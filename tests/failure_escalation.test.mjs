/**
 * failureLevel() — severity of the n-th consecutive failed market scan / balance sync.
 * A one-off Oanda 401/503 must stay at warn; an outage must reach error, then repeat sparsely.
 *
 *   npm run test:escalation
 */
import assert from 'assert';
import { failureLevel } from '../src/failure_escalation.js';

// Scan settings: escalate after 2, repeat every 4th.
const scan = n => failureLevel(n, 2, 4);
assert.strictEqual(scan(1), 'warn', 'one-off failed scan is warn');
assert.strictEqual(scan(2), 'error', 'second consecutive failed scan is error');
assert.strictEqual(scan(3), 'warn', 'between reports is warn');
assert.strictEqual(scan(4), 'error', 'every 4th is error');
assert.strictEqual(scan(5), 'warn');
assert.strictEqual(scan(8), 'error');

// A 3-hour outage (12 scans) writes 4 error lines, not 12.
const errs = Array.from({ length: 12 }, (_, i) => scan(i + 1)).filter(l => l === 'error').length;
assert.strictEqual(errs, 4, '12 failed scans -> 4 error lines');

// Monitor-style settings (3 / 10) behave the same way.
const mon = n => failureLevel(n, 3, 10);
assert.deepStrictEqual([1, 2, 3, 4, 10, 11, 20].map(mon), ['warn', 'warn', 'error', 'warn', 'error', 'warn', 'error']);

console.log('failure_escalation: 9 assertions passed');
