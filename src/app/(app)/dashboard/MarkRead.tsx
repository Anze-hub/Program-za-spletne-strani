'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/components/api';

export function MarkNotificationsRead() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-ghost px-2 py-1 text-xs"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await api('/api/notifications', { body: { action: 'mark_all_read' } }).catch(() => {});
        setBusy(false);
        router.refresh();
      }}
    >
      Mark all as read
    </button>
  );
}
