'use client';

export const WORKSPACE_DATA_CHANGED = 'agenttrace:workspace-data-changed';

export function publishWorkspaceDataChanged(storeName: string): void {
  window.dispatchEvent(new CustomEvent(WORKSPACE_DATA_CHANGED, { detail: { storeName } }));
}
