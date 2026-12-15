const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  INVITE_TTL_MS, IDLE_TTL_MS, MAX_SESSION_MS,
  splitToken, expirationReason, nextAlarmAt, inviteExpired,
  validClientMessageId, validMessageText
} = require('../.test-build/worker/sessionLogic.js');

test('tokens require a random-looking routing ID and secret, without message content', () => {
  const id = 'A'.repeat(22);
  const secret = 'z'.repeat(43);
  assert.deepEqual(splitToken(id + '.' + secret), { sessionId: id, secret });
  for (const bad of ['', 'hello', 'message=coffee', id + '.short', id + '.' + secret + '.extra']) {
    assert.equal(splitToken(bad), null);
  }
});

test('idle and absolute session expiry are exact, and the earliest alarm wins', () => {
  const created = 1_000_000;
  assert.equal(INVITE_TTL_MS, 600_000);
  assert.equal(IDLE_TTL_MS, 1_800_000);
  assert.equal(MAX_SESSION_MS, 5_400_000);
  assert.equal(expirationReason(created, created, created + IDLE_TTL_MS - 1), null);
  assert.equal(expirationReason(created, created, created + IDLE_TTL_MS), 'idle_timeout');
  const active = created + 4_500_000;
  assert.equal(expirationReason(created, active, created + MAX_SESSION_MS - 1), null);
  assert.equal(expirationReason(created, active, created + MAX_SESSION_MS), 'max_duration');
  assert.equal(nextAlarmAt(created, active), created + MAX_SESSION_MS);
  assert.equal(nextAlarmAt(created, created), created + IDLE_TTL_MS);
});

test('one-time invitation expires exactly at its ten-minute deadline', () => {
  const created = 1_000_000;
  const inviteExpiresAt = created + INVITE_TTL_MS;
  assert.equal(inviteExpired(inviteExpiresAt, inviteExpiresAt - 1), false);
  assert.equal(inviteExpired(inviteExpiresAt, inviteExpiresAt), true);
  assert.equal(inviteExpired(inviteExpiresAt, inviteExpiresAt + 1), true);
});

test('message IDs and text are bounded before acceptance', () => {
  assert.equal(validClientMessageId('call_12345678'), true);
  assert.equal(validClientMessageId('bad id'), false);
  assert.equal(validClientMessageId('x'), false);
  assert.equal(validMessageText('One coffee, please.'), true);
  assert.equal(validMessageText('   '), false);
  assert.equal(validMessageText('a'.repeat(2_001)), false);
  assert.equal(validMessageText('unsafe\u0000text'), false);
});
