import assert from 'node:assert/strict';
import test from 'node:test';
import { getFreightBoardEmptyState } from './emptyState';

test('unfiltered empty states explain the selected freight-board tab', () => {
  assert.deepEqual(getFreightBoardEmptyState('available', false), {
    title: 'No loads available right now',
    description: 'Newly published shipments will appear here.',
    action: null,
  });
  assert.deepEqual(getFreightBoardEmptyState('bids', false), {
    title: 'No active bids yet',
    description: 'Loads you book will appear here.',
    action: 'browse-available',
  });
  assert.deepEqual(getFreightBoardEmptyState('completed', false), {
    title: 'No completed loads yet',
    description: 'Completed shipments will appear here.',
    action: null,
  });
});

test('filtered empty states offer a clear-filters action for every tab', () => {
  for (const tab of ['available', 'bids', 'completed'] as const) {
    const state = getFreightBoardEmptyState(tab, true);
    assert.match(state.title, /match these filters/);
    assert.equal(state.action, 'clear-filters');
  }
});
