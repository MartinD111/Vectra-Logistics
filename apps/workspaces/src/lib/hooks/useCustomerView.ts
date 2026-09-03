import { useState, useEffect } from 'react';

export function useCustomerView() {
  const [isCustomerView, setIsCustomerView] = useState(false);

  useEffect(() => {
    // Initial load
    const stored = localStorage.getItem('vectra-dashboard-view-mode');
    if (stored === 'customer') {
      setIsCustomerView(true);
    }

    // Listener for changes
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'vectra-dashboard-view-mode') {
        setIsCustomerView(e.newValue === 'customer');
      }
    };

    const handleCustomChange = () => {
      const current = localStorage.getItem('vectra-dashboard-view-mode');
      setIsCustomerView(current === 'customer');
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('vectra-dashboard-view-mode-changed', handleCustomChange);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('vectra-dashboard-view-mode-changed', handleCustomChange);
    };
  }, []);

  const setCustomerView = (value: boolean) => {
    setIsCustomerView(value);
    localStorage.setItem('vectra-dashboard-view-mode', value ? 'customer' : 'operator');
    window.dispatchEvent(new Event('vectra-dashboard-view-mode-changed'));
  };

  return { isCustomerView, setCustomerView };
}
