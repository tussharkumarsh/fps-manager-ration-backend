import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeMonth, sanitizeMachineEntries } from '../src/lib/machineDistribution';

test('sanitizeMachineEntries keeps finite numbers and a blank opening as null', () => {
    assert.deepEqual(
        sanitizeMachineEntries({
            Wheat: { opening: '12.5', allotted: '3370', permitNo: ' PRM/2026/114 ', permitDate: '2026-11-03', distributed: 3360.5 },
            rice: { opening: '', allotted: 'abc', permitNo: 4471, permitDate: '2026-02-30', distributed: null },
            sugar: {},
            ' ': { allotted: 1 },
        }),
        {
            wheat: { opening: 12.5, allotted: 3370, permitNo: 'PRM/2026/114', permitDate: '2026-11-03', distributed: 3360.5 },
            rice: { opening: null, allotted: 0, permitNo: '4471', permitDate: '', distributed: 0 },
            sugar: { opening: null, allotted: 0, permitNo: '', permitDate: '', distributed: 0 },
        }
    );
});

test('sanitizeMachineEntries drops permit values that are not text or a real date', () => {
    const { wheat } = sanitizeMachineEntries({
        wheat: { permitNo: { x: 1 }, permitDate: '03-11-2026' },
    });
    assert.equal(wheat.permitNo, '');
    assert.equal(wheat.permitDate, '');
    assert.equal(sanitizeMachineEntries({ rice: { permitNo: 'x'.repeat(80) } }).rice.permitNo.length, 50);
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
