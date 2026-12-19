import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../../api/src/plans.ts';
import * as web from '../src/lib/plans.ts';

test('the plan table on the phone matches the server', () => {
  assert.deepEqual(web.PLANS, api.PLANS);
  assert.deepEqual(web.FEATURES, api.FEATURES);
  for (const f of web.FEATURES) assert.ok(web.FEATURE_LABEL[f], `label for ${f}`);
  assert.equal(web.featuresOf('free').length, 5);
});
