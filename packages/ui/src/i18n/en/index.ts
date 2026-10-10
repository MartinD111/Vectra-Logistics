import { a11y } from './a11y';
import { common } from './common';
import { risk } from './risk';
import { status } from './status';

export const en = { ...common, ...status, ...risk, ...a11y } as const;
