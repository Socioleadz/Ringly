import React from 'react';
import { SettingsView } from '../components/AdminViews';
import type { BootstrapPayload } from '../lib/types';

export const SettingsPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <SettingsView {...props} />
);
