export type FreightBoardTab = 'available' | 'bids' | 'completed';

export interface FreightBoardEmptyState {
  title: string;
  description: string;
  action: 'clear-filters' | 'browse-available' | null;
}

export function getFreightBoardEmptyState(
  tab: FreightBoardTab,
  hasActiveFilters: boolean,
): FreightBoardEmptyState {
  if (hasActiveFilters) {
    const tabLabel = tab === 'available'
      ? 'available loads'
      : tab === 'bids'
        ? 'active bids'
        : 'completed loads';

    return {
      title: `No ${tabLabel} match these filters`,
      description: 'Clear or change your filters to see more results.',
      action: 'clear-filters',
    };
  }

  if (tab === 'bids') {
    return {
      title: 'No active bids yet',
      description: 'Loads you book will appear here.',
      action: 'browse-available',
    };
  }

  if (tab === 'completed') {
    return {
      title: 'No completed loads yet',
      description: 'Completed shipments will appear here.',
      action: null,
    };
  }

  return {
    title: 'No loads available right now',
    description: 'Newly published shipments will appear here.',
    action: null,
  };
}
