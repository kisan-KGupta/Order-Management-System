import { createContext } from 'react';
import type { User } from '../types/api.ts';
export const AccountContext = createContext<{
  updated: (user: User) => void;
  passwordChanged: () => void;
}>({ updated: () => {}, passwordChanged: () => {} });
