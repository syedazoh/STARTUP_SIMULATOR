import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTilt,
  computeMagneticOffset,
  computeMenuOrigin,
  measurePillRect,
} from '../src/appearance/interactions.mjs';

test('magnetic button offset stays strictly within configured bounds and respects reduced motion', () => {
  const rect = { left: 100, top: 100, width: 120, height: 48 };
  const rightEdge = computeMagneticOffset(260, 124, rect, 6, false);
  assert.equal(rightEdge.x, 6);
  assert.equal(rightEdge.y, 0);
  const center = computeMagneticOffset(160, 124, rect, 6, false);
  assert.deepEqual(center, { x: 0, y: 0 });
  const reduced = computeMagneticOffset(260, 160, rect, 6, true);
  assert.deepEqual(reduced, { x: 0, y: 0 });
});

test('velocity tilt clamps angles strictly within +/- maxDeg and resets on reduced motion', () => {
  const extreme = clampTilt(500, -500, 3, false);
  assert.equal(extreme.rotateY, 3);
  assert.equal(extreme.rotateX, 3);
  assert.ok(Math.abs(extreme.skewX) <= 1.6);
  const reduced = clampTilt(500, 500, 3, true);
  assert.deepEqual(reduced, { rotateX: 0, rotateY: 0, skewX: 0 });
});

test('pill glide measures relative offset cleanly and origin-aware menu anchors to viewport edge', () => {
  const pill = measurePillRect(
    { left: 20, top: 10, width: 400, height: 50 },
    { left: 140, top: 15, width: 90, height: 40 },
  );
  assert.deepEqual(pill, { left: 120, top: 5, width: 90, height: 40, visible: true });
  assert.equal(measurePillRect(null, null).visible, false);
  assert.equal(
    computeMenuOrigin({ left: 1100, width: 80, bottom: 100 }, 1440, 900),
    'top right',
  );
  assert.equal(
    computeMenuOrigin({ left: 40, width: 80, bottom: 760 }, 1440, 900),
    'bottom left',
  );
});
