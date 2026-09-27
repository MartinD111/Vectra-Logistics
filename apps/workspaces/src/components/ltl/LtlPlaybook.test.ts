import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

console.log('Running LTL Playbook documentation & UI contract unit tests...');

// 1. Verify markdown playbook documentation file exists and contains mandatory operational sections
const playbookPath = path.resolve(__dirname, '../../../../../docs/LTL-CONSOLIDATION-PLAYBOOK.md');
assert.ok(fs.existsSync(playbookPath), 'docs/LTL-CONSOLIDATION-PLAYBOOK.md must exist');

const playbookContent = fs.readFileSync(playbookPath, 'utf8');
assert.ok(playbookContent.includes('Overview & Core Principles'), 'Playbook must contain Overview section');
assert.ok(playbookContent.includes('Capacity Constraints & Leg Simulation'), 'Playbook must contain Capacity Constraints section');
assert.ok(playbookContent.includes('Resolving Credit-Risk Semaphore Blocks'), 'Playbook must contain Credit-Risk section');
assert.ok(playbookContent.includes('Operational Dispatch Workflow'), 'Playbook must contain Operational Workflow section');
assert.ok(playbookContent.includes('HTTP 403 Forbidden'), 'Playbook must reference HTTP 403 credit-risk enforcement');

// 2. Verify LtlPlaybookDrawer component file exists and exports LtlPlaybookDrawer
const componentPath = path.resolve(__dirname, './LtlPlaybookDrawer.tsx');
assert.ok(fs.existsSync(componentPath), 'LtlPlaybookDrawer.tsx must exist');

const componentContent = fs.readFileSync(componentPath, 'utf8');
assert.ok(componentContent.includes('export function LtlPlaybookDrawer'), 'Component must export LtlPlaybookDrawer function');
assert.ok(componentContent.includes('LTL Optimization Playbook'), 'Component must render playbook title');
assert.ok(componentContent.includes('Credit Guard'), 'Component must render Credit Guard tab');
assert.ok(componentContent.includes('Capacity & Rules'), 'Component must render Capacity tab');
assert.ok(componentContent.includes('Runbook'), 'Component must render Runbook tab');

console.log('LTL Playbook unit tests passed successfully!');
