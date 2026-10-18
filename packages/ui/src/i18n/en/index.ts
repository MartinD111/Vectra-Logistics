import { a11y } from './a11y';
import { auth } from './auth';
import { common } from './common';
import { launch } from './launch';
import { risk } from './risk';
import { shell } from './shell';
import { status } from './status';
import { fleet } from './fleet';
import { programs } from './programs';

export const en = { ...common, ...status, ...risk, ...a11y, ...shell, ...launch, ...auth, ...fleet, ...programs } as const;
