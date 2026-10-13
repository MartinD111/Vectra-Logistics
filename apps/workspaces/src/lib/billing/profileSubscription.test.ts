import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getProfileSubscriptionView } from './profileSubscription';

test('active subscribers see Subscriber as current and cannot change plans here', () => {
  const view = getProfileSubscriptionView('active');

  assert.equal(view.currentPlan, 'subscriber');
  assert.equal(view.currentPlanLabel, 'Subscriber');
  assert.equal(view.actions.subscriber.label, 'Current Plan');
  assert.equal(view.actions.free.label, 'Plan changes unavailable');
  assert.equal(view.actions.subscriber.disabled, true);
  assert.equal(view.actions.free.disabled, true);
});

for (const subscription of ['inactive', 'none'] as const) {
  test(`${subscription} accounts see Free Tier as current without an active upgrade action`, () => {
    const view = getProfileSubscriptionView(subscription);

    assert.equal(view.currentPlan, 'free');
    assert.equal(view.currentPlanLabel, 'Free Tier');
    assert.equal(view.actions.free.label, 'Current Plan');
    assert.equal(view.actions.subscriber.label, 'Plan changes unavailable');
    assert.equal(view.actions.subscriber.disabled, true);
    assert.equal(view.actions.free.disabled, true);
  });
}

test('signed-out visitors are prompted to sign in instead of being assigned a plan', () => {
  const view = getProfileSubscriptionView(null);

  assert.equal(view.currentPlan, null);
  assert.equal(view.currentPlanLabel, 'Sign in to view your plan');
  assert.equal(view.actions.subscriber.label, 'Sign in to view plan');
  assert.equal(view.actions.free.label, 'Sign in to view plan');
  assert.equal(view.actions.subscriber.disabled, true);
  assert.equal(view.actions.free.disabled, true);
});
