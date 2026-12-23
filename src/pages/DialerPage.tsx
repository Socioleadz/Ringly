import React from 'react';
import { DialerView } from '../components/DialerView';
import type { BootstrapPayload, Contact } from '../lib/types';

interface DialerPageProps {
  data: BootstrapPayload;
  selectedContact: Contact | null;
  onSelectContact: (contact: Contact | null) => void;
  onRefresh: () => void;
  onOpenScripts: () => void;
  onCallActiveChange?: (active: boolean) => void;
}

export const DialerPage: React.FC<DialerPageProps> = (props) => <DialerView {...props} />;
