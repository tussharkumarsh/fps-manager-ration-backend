import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeStartEntries } from '../src/lib/goshwaraStart';

test('sanitizeStartEntries keeps finite figures, negative balances included', () => {
    assert.deepEqual(
        sanitizeStartEntries({
            Wheat: { opening: '-247.5', received: '3374' },
            ' Wheat-PMGKAY ': { opening: 12, received: 'abc' },
            rice: { opening: '', received: null },
            sugar: 'x',
            ' ': { opening: 1 },
        }),
        {
            wheat: { opening: -247.5, received: 3374 },
            'wheat-pmgkay': { opening: 12, received: 0 },
            rice: { opening: 0, received: 0 },
            sugar: { opening: 0, received: 0 },
        }
    );
});

test('sanitizeStartEntries ignores what is not an object of items', () => {
    assert.deepEqual(sanitizeStartEntries(null), {});
    assert.deepEqual(sanitizeStartEntries([1, 2]), {});
    assert.deepEqual(sanitizeStartEntries('wheat'), {});
});

test('sanitizeStartEntries keeps at most 50 items', () => {
    const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`item${i}`, { opening: i }]));
    assert.equal(Object.keys(sanitizeStartEntries(many)).length, 50);
});
