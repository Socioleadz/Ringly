import React from 'react';
import { ContactsView } from '../components/ContactsView';
import type { BootstrapPayload, Contact } from '../lib/types';

interface ContactsPageProps {
  data: BootstrapPayload;
  onRefresh: () => void;
  onCallContact: (contact: Contact) => void;
}

export const ContactsPage: React.FC<ContactsPageProps> = (props) => <ContactsView {...props} />;
