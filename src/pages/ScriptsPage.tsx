import React from 'react';
import { ScriptsView } from '../components/ScriptsView';
import type { BootstrapPayload } from '../lib/types';

export const ScriptsPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <ScriptsView {...props} />
);
