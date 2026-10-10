import assert from 'node:assert/strict';
import test from 'node:test';
import { VxDialog } from './VxDialog';
import { VxEmptyState } from './VxEmptyState';
import { VxIconButton } from './VxIconButton';
import { VxInput } from './VxInput';
import { VxTabs } from './VxTabs';

const noop = (): void => undefined;
const TABS = [{ id: 'all', label: 'All loads' }];

// Never invoked. The file is type-checked by ts-node (this test run) and by tsc (typecheck:ui):
// an unused @ts-expect-error means a contract was loosened and fails both.
// Every ts-expect-error target stays on ONE physical line (errors are reported at the opening tag).
export function typeContracts(): void {
  // --- VxDialog: title, confirmLabel and dismissLabel are required ---
  // @ts-expect-error confirmLabel is required
  const dialogNoConfirm = <VxDialog open onConfirm={noop} onDismiss={noop} title="Save changes?" dismissLabel="Keep editing">Body</VxDialog>;
  // @ts-expect-error dismissLabel is required
  const dialogNoDismiss = <VxDialog open onConfirm={noop} onDismiss={noop} title="Save changes?" confirmLabel="Save changes">Body</VxDialog>;
  // @ts-expect-error title is required
  const dialogNoTitle = <VxDialog open onConfirm={noop} onDismiss={noop} confirmLabel="Save changes" dismissLabel="Keep editing">Body</VxDialog>;

  // --- VxEmptyState: variant is required; variant empty needs title and body ---
  // @ts-expect-error title is required for variant empty
  const emptyNoTitle = <VxEmptyState variant="empty" body="Clear the filters or create a load to get started." />;
  // @ts-expect-error body is required for variant empty
  const emptyNoBody = <VxEmptyState variant="empty" title="No loads match these filters" />;
  // @ts-expect-error title and body are required for variant empty
  const emptyNeither = <VxEmptyState variant="empty" />;
  // @ts-expect-error variant is required
  const emptyNoVariant = <VxEmptyState title="No loads match these filters" body="Clear the filters or create a load to get started." />;

  // --- VxIconButton: aria-label is required ---
  // @ts-expect-error aria-label is required
  const iconNoLabel = <VxIconButton icon={<span />} />;

  // --- VxInput: label XOR aria-label ---
  // @ts-expect-error neither label nor aria-label
  const inputNoLabel = <VxInput />;
  // @ts-expect-error both label and aria-label
  const inputBothLabels = <VxInput label="Client name" aria-label="Client name" />;

  // --- VxTabs: aria-label is required ---
  // @ts-expect-error aria-label is required
  const tabsNoLabel = <VxTabs tabs={TABS} value="all" onValueChange={noop} />;

  // --- Positive controls: these MUST compile without any suppression ---
  const okDialog = <VxDialog open onConfirm={noop} onDismiss={noop} title="Save changes?" confirmLabel="Save changes" dismissLabel="Keep editing">Body</VxDialog>;
  const okDialogDestructive = <VxDialog open variant="destructive" onConfirm={noop} onDismiss={noop} title="Delete client?" confirmLabel="Delete client" dismissLabel="Keep client">Body</VxDialog>;
  const okEmpty = <VxEmptyState variant="empty" title="No loads match these filters" body="Clear the filters or create a load to get started." />;
  const okRoadmap = <VxEmptyState variant="roadmap" />;
  const okError = <VxEmptyState variant="error" />;
  const okIconButton = <VxIconButton aria-label="Edit client" icon={<span />} />;
  const okInputAria = <VxInput aria-label="Client name" />;
  const okInputLabel = <VxInput label="Client name" />;
  const okTabs = <VxTabs aria-label="Load views" tabs={TABS} value="all" onValueChange={noop} />;

  void [
    dialogNoConfirm, dialogNoDismiss, dialogNoTitle, emptyNoTitle, emptyNoBody, emptyNeither, emptyNoVariant,
    iconNoLabel, inputNoLabel, inputBothLabels, tabsNoLabel,
    okDialog, okDialogDestructive, okEmpty, okRoadmap, okError, okIconButton, okInputAria, okInputLabel, okTabs,
  ];
}

test('type-level contracts are enforced by tsc and ts-node', () => {
  assert.equal(typeof typeContracts, 'function');
});
