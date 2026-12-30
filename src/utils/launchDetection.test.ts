import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLaunchIntro } from './launchDetection';

test('Fresh browsing launch without session marker plays cinematic intro', () => {
  const res = evaluateLaunchIntro({
    hasSessionMarker: false,
    navigationType: 'navigate',
    isAutostartParam: false,
    isBfcacheRestore: false,
  });
  assert.deepEqual(res, { shouldPlayIntro: true, reason: 'fresh_launch' });
});

test('Unknown navigation timing on fresh tab still plays intro when no session marker exists', () => {
  const res = evaluateLaunchIntro({
    hasSessionMarker: false,
    navigationType: 'unknown',
  });
  assert.deepEqual(res, { shouldPlayIntro: true, reason: 'fresh_launch' });
});

test('Normal refresh and hard refresh (navigationType reload) skip intro even if storage was cleared', () => {
  assert.deepEqual(
    evaluateLaunchIntro({ hasSessionMarker: false, navigationType: 'reload' }),
    { shouldPlayIntro: false, reason: 'reload' }
  );
  assert.deepEqual(
    evaluateLaunchIntro({ hasSessionMarker: true, navigationType: 'reload' }),
    { shouldPlayIntro: false, reason: 'reload' }
  );
});

test('Existing session marker skips intro across tab restores and internal re-inits', () => {
  assert.deepEqual(
    evaluateLaunchIntro({ hasSessionMarker: true, navigationType: 'navigate' }),
    { shouldPlayIntro: false, reason: 'existing_session' }
  );
});

test('Back-forward cache restore never replays intro', () => {
  assert.deepEqual(
    evaluateLaunchIntro({ hasSessionMarker: false, navigationType: 'navigate', isBfcacheRestore: true }),
    { shouldPlayIntro: false, reason: 'bfcache' }
  );
  assert.deepEqual(
    evaluateLaunchIntro({ hasSessionMarker: false, navigationType: 'back_forward' }),
    { shouldPlayIntro: false, reason: 'bfcache' }
  );
});

test('autostart query parameter bypasses intro cleanly for direct workspace entry', () => {
  assert.deepEqual(
    evaluateLaunchIntro({ hasSessionMarker: false, navigationType: 'navigate', isAutostartParam: true }),
    { shouldPlayIntro: false, reason: 'autostart' }
  );
});
