import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getStage, formatTime } from '../src/plan.ts';

for (const minutes of [2, 3, 4]) {
  test(`${minutes} 分钟方案按顺序覆盖全部四个区域和十二个牙面步骤`, () => {
    const step = minutes * 60_000 / 12;
    assert.equal(getStage(-1, minutes), 0);
    for (let stage = 0; stage < 12; stage++) {
      assert.equal(getStage(stage * step, minutes), stage);
      assert.equal(getStage((stage + 1) * step - 1, minutes), stage);
    }
    assert.equal(getStage(minutes * 60_000, minutes), 11);
  });
}

test('倒计时向上取整，结束后不显示负数', () => {
  assert.equal(formatTime(120_000), '02:00');
  assert.equal(formatTime(119_999), '02:00');
  assert.equal(formatTime(59_001), '01:00');
  assert.equal(formatTime(1), '00:01');
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(-100), '00:00');
});
