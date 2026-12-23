import React from 'react';
import { RemindersView } from '../components/RemindersView';
import type { BootstrapPayload } from '../lib/types';

export const RemindersPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <RemindersView {...props} />
);
