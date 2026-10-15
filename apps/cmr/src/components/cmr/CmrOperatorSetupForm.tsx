'use client';

interface CmrOperatorSetupFormProps {
  onAdd: () => void;
}

export function CmrOperatorSetupForm({ onAdd }: CmrOperatorSetupFormProps) {
  return (
    <div className="flex items-end gap-2 mb-4">
      <div className="flex-1 min-w-0">
        <label htmlFor="cmr-operator-name" className="label-xs mb-1 block">Ime in priimek</label>
        <input
          id="cmr-operator-name"
          placeholder="npr. M. Novak"
          className="input-field w-full text-xs"
        />
      </div>
      <div className="w-16 shrink-0">
        <label htmlFor="cmr-operator-initials" className="label-xs mb-1 block">Inicialke</label>
        <input
          id="cmr-operator-initials"
          placeholder="AB"
          maxLength={3}
          className="input-field w-full text-center uppercase font-bold text-xs"
        />
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="bg-vx-accent hover:brightness-95 text-vx-accent-fg px-3 h-9 rounded-lg font-bold text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent focus-visible:ring-offset-2 transition"
      >
        Dodaj
      </button>
    </div>
  );
}
