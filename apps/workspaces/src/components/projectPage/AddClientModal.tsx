'use client';

// Shared "Add client" modal — extracted from CrmClientsBlock.tsx's inline form
// so the CRM dashboard (and any future entry point) can reuse the same
// field set/validation without duplicating the form markup.

import { useState } from 'react';
import { X } from 'lucide-react';
import { useCreateClient } from '@/lib/hooks/useCrm';

const COUNTRIES = ['SI', 'DE', 'AT', 'IT', 'HR', 'HU', 'FR', 'NL', 'BE', 'PL', 'CZ', 'SK', 'ES', 'RS', 'CH', 'GB', 'TR'];

interface AddClientModalProps {
  open: boolean;
  onClose: () => void;
}

export function AddClientModal({ open, onClose }: AddClientModalProps) {
  const create = useCreateClient();
  const [name, setName] = useState('');
  const [country, setCountry] = useState('DE');
  const [vatId, setVatId] = useState('');
  const [limit, setLimit] = useState('10000');
  const [rate, setRate] = useState('');

  if (!open) return null;

  const reset = () => {
    setName('');
    setCountry('DE');
    setVatId('');
    setLimit('10000');
    setRate('');
  };

  const submit = () => {
    if (!name.trim()) return;
    create.mutate(
      {
        name: name.trim(),
        country,
        vat_id: vatId.trim() || null,
        credit_limit: Number(limit) || 10000,
        default_rate_eur: rate ? Number(rate) : null,
      },
      {
        onSuccess: () => {
          reset();
          onClose();
        },
      }
    );
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="saas-card max-w-md w-full mx-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-client-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 id="add-client-dialog-title" className="text-sm font-bold text-gray-900 dark:text-white">Add client</h3>
          <button
            type="button"
            aria-label="Close add client dialog"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <label htmlFor="add-client-name" className="mb-1 block text-[10px] font-semibold text-gray-500 dark:text-gray-400">Client name</label>
            <input
              id="add-client-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="saas-input !py-1.5 text-sm w-full"
            />
          </div>
          <div>
            <label htmlFor="add-client-country" className="mb-1 block text-[10px] font-semibold text-gray-500 dark:text-gray-400">Country</label>
            <select
              id="add-client-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="saas-input !py-1.5 text-sm w-full"
            >
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="add-client-vat-id" className="mb-1 block text-[10px] font-semibold text-gray-500 dark:text-gray-400">VAT ID</label>
            <input
              id="add-client-vat-id"
              value={vatId}
              onChange={(e) => setVatId(e.target.value)}
              placeholder="e.g. DE811907980"
              className="saas-input !py-1.5 text-sm w-full"
            />
          </div>
          <div>
            <label htmlFor="add-client-credit-limit" className="mb-1 block text-[10px] font-semibold text-gray-500 dark:text-gray-400">Credit limit (€)</label>
            <input
              id="add-client-credit-limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              type="number"
              className="saas-input !py-1.5 text-sm w-full"
            />
          </div>
          <div>
            <label htmlFor="add-client-default-rate" className="mb-1 block text-[10px] font-semibold text-gray-500 dark:text-gray-400">Default rate (€) · optional</label>
            <input
              id="add-client-default-rate"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              type="number"
              className="saas-input !py-1.5 text-sm w-full"
            />
          </div>
        </div>

        <button
          onClick={submit}
          disabled={!name.trim() || create.isPending}
          className="w-full mt-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700 disabled:opacity-60"
        >
          {create.isPending ? 'Adding…' : 'Add client'}
        </button>
      </div>
    </div>
  );
}
