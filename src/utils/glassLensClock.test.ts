import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveFrameMonitor } from './glassLensClock';

test('AdaptiveFrameMonitor ignores first frame after resume and extreme outliers', () => {
  const monitor = new AdaptiveFrameMonitor();
  // First frame after resume is ignored even if slow
  assert.equal(monitor.recordFrame(48), false);
  assert.equal(monitor.isPerfDegraded(), false);
  assert.equal(monitor.getSnapshot().slowStreak, 0);

  // Outliers (>= 200ms or <= 4ms) are ignored
  assert.equal(monitor.recordFrame(500), false);
  assert.equal(monitor.recordFrame(2), false);
  assert.equal(monitor.getSnapshot().slowStreak, 0);
});

test('Healthy 60Hz display never degrades and recovers cleanly after a transient stall', () => {
  const monitor = new AdaptiveFrameMonitor();
  monitor.recordFrame(16.67); // skipped first sample

  // Steady 60Hz frames stay healthy
  for (let i = 0; i < 40; i++) {
    monitor.recordFrame(16.67);
    assert.equal(monitor.isPerfDegraded(), false);
  }

  // Isolated slow spikes spread across healthy 60Hz frames must decay instead of accumulating forever
  for (let cycle = 0; cycle < 15; cycle++) {
    monitor.recordFrame(32);
    monitor.recordFrame(16.67);
    monitor.recordFrame(16.67);
    assert.equal(monitor.isPerfDegraded(), false, 'isolated spikes on 60Hz must not accumulate into permanent degradation');
  }

  // Sustained overload trips perfDegraded
  let tripped = false;
  for (let i = 0; i < 14; i++) {
    if (monitor.recordFrame(33.33)) {
      tripped = monitor.isPerfDegraded();
    }
  }
  assert.equal(tripped, true, 'sustained dropped frames must trip perfDegraded');
  assert.equal(monitor.isPerfDegraded(), true);

  // Healthy 60Hz frames MUST recover perfDegraded (fixing the old <13ms lockout bug!)
  let recovered = false;
  for (let i = 0; i < 36; i++) {
    if (monitor.recordFrame(16.67) && !monitor.isPerfDegraded()) {
      recovered = true;
    }
  }
  assert.equal(recovered, true, 'healthy 60Hz display must recover from perfDegraded');
  assert.equal(monitor.isPerfDegraded(), false);
});

test('90Hz and 120Hz displays recover adaptive cadence cleanly without oscillating', () => {
  const monitor = new AdaptiveFrameMonitor();
  monitor.recordFrame(8.33); // skip first

  // Healthy 120Hz baseline
  for (let i = 0; i < 20; i++) {
    monitor.recordFrame(8.33);
  }
  assert.equal(monitor.isPerfDegraded(), false);
  assert.ok(monitor.getAutoAdaptiveInterval() < 10);

  // Sustained stall drops to standard interval and perfDegraded
  for (let i = 0; i < 15; i++) {
    monitor.recordFrame(35);
  }
  assert.equal(monitor.isPerfDegraded(), true);
  assert.ok(monitor.getAutoAdaptiveInterval() > 15);

  // Healthy 120Hz frames recover both interval and perfDegraded with no flip-flop
  let transitions = 0;
  for (let i = 0; i < 40; i++) {
    if (monitor.recordFrame(8.33)) transitions++;
  }
  assert.equal(transitions, 1, 'recovery must transition once without oscillating');
  assert.equal(monitor.isPerfDegraded(), false);
  assert.ok(monitor.getAutoAdaptiveInterval() < 10);

  // 90Hz healthy display stays non-degraded and recovers if stalled
  const monitor90 = new AdaptiveFrameMonitor();
  monitor90.recordFrame(11.11); // skip first
  for (let i = 0; i < 15; i++) {
    monitor90.recordFrame(30);
  }
  assert.equal(monitor90.isPerfDegraded(), true);
  for (let i = 0; i < 36; i++) {
    monitor90.recordFrame(11.11);
  }
  assert.equal(monitor90.isPerfDegraded(), false);
});

test('resetAfterResume clears stale streaks and skips next sample', () => {
  const monitor = new AdaptiveFrameMonitor();
  monitor.recordFrame(16.67); // skip first
  for (let i = 0; i < 8; i++) {
    monitor.recordFrame(32);
  }
  assert.equal(monitor.getSnapshot().slowStreak, 8);

  monitor.resetAfterResume();
  assert.equal(monitor.getSnapshot().slowStreak, 0);
  assert.equal(monitor.recordFrame(45), false); // first sample after resume skipped
  assert.equal(monitor.getSnapshot().slowStreak, 0);
});
