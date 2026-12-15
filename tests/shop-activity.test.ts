import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDayActivity, activityMonth, activityYear } from '../src/lib/shopActivity';

// Trimmed from the portal's dateWiseTransDetails answer (FPS 151209500212, Nov 2026).
const day = (transdate: string, transtime: string, avilcards: string) => ({
  date: null, avilcards, transdate, transtime, offlinedate: transdate, offlinetime: transtime, commoditylist: [],
});

test('parseDayActivity: days oldest first, with cards and the last transaction time', () => {
  const body = {
    respcode: '200',
    respmsg: 'Sucess',
    dateWiseList: [day('07-11-2026', '10:16:43', '35'), day('06-11-2026', '10:09:41', '16')],
  };
  assert.deepEqual(parseDayActivity(body), [
    { date: '2026-11-06', lastTime: '10:09:41', cards: 16 },
    { date: '2026-11-07', lastTime: '10:16:43', cards: 35 },
  ]);
});

test('parseDayActivity: "No Data Found" is an empty month, other failures throw', () => {
  assert.deepEqual(parseDayActivity({ respcode: '500', respmsg: 'No Data Found', dateWiseList: null }), []);
  assert.throws(() => parseDayActivity({ respcode: '500', respmsg: 'Internal error' }), /500/);
});

test('parseDayActivity: a repeated date is merged, keeping the later time', () => {
  const body = { respcode: '200', dateWiseList: [day('06-11-2026', '10:09:41', '16'), day('06-11-2026', '14:00:00', '2')] };
  assert.deepEqual(parseDayActivity(body), [{ date: '2026-11-06', lastTime: '14:00:00', cards: 18 }]);
});

test('activityMonth / activityYear validate their input', () => {
  assert.equal(activityMonth('011'), '11');
  assert.equal(activityMonth('13'), null);
  assert.equal(activityYear('2026'), '2026');
  assert.equal(activityYear('26'), null);
});
