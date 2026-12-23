import React from 'react';
import { TeamView } from '../components/AdminViews';
import type { BootstrapPayload } from '../lib/types';

export const TeamAndTargetsPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <TeamView {...props} />
);
