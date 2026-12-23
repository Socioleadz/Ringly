import React from 'react';
import { ProvidersView } from '../components/AdminViews';
import type { BootstrapPayload } from '../lib/types';

export const ProvidersPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <ProvidersView {...props} />
);
