import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeMonth, sanitizeMachineEntries } from '../src/lib/machineDistribution';

test('sanitizeMachineEntries keeps finite numbers and a blank opening as null', () => {
    assert.deepEqual(
        sanitizeMachineEntries({
            Wheat: { opening: '12.5', allotted: '3370', distributed: 3360.5 },
            rice: { opening: '', allotted: 'abc', distributed: null },
            sugar: {},
            ' ': { allotted: 1 },
        }),
        {
            wheat: { opening: 12.5, allotted: 3370, distributed: 3360.5 },
            rice: { opening: null, allotted: 0, distributed: 0 },
            sugar: { opening: null, allotted: 0, distributed: 0 },
        }
    );
});

test('sanitizeMachineEntries ignores anything that is not an object', () => {
    assert.deepEqual(sanitizeMachineEntries(null), {});
    assert.deepEqual(sanitizeMachineEntries([1, 2]), {});
    assert.deepEqual(sanitizeMachineEntries('x'), {});
});

test('normalizeMonth stores months without padding', () => {
    assert.equal(normalizeMonth('05'), '5');
    assert.equal(normalizeMonth(11), '11');
    assert.equal(normalizeMonth('13'), null);
    assert.equal(normalizeMonth(''), null);
});
