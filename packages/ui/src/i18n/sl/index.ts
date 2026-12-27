import type { en } from '../en';
import { a11y } from './a11y';
import { auth } from './auth';
import { automations } from './automations';
import { common } from './common';
import { fleet } from './fleet';
import { launch } from './launch';
import { programs } from './programs';
import { risk } from './risk';
import { shell } from './shell';
import { status } from './status';

export const sl: Record<keyof typeof en, string> = {
  ...common,
  ...status,
  ...risk,
  ...a11y,
  ...shell,
  ...launch,
  ...auth,
  ...fleet,
  ...programs,
  ...automations,
} as const;
