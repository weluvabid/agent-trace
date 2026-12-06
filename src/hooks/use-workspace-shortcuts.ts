'use client';

import { useEffect } from 'react';

type DispatchCreate = (action: string) => void;

export function useWorkspaceShortcuts(
  createMenuOpen: boolean,
  setCreateMenuOpen: (open: boolean) => void,
  dispatchCreate: DispatchCreate,
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.isComposing)
        return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      const isEditing =
        target?.isContentEditable ||
        Boolean(
          target?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'),
        );

      if (createMenuOpen && /^[1-4]$/.test(event.key) && !isEditing) {
        event.preventDefault();
        dispatchCreate(
          (
            {
              '1': 'groq-task',
              '2': 'local-task',
              '3': 'evaluation',
              '4': 'suite',
            } as const
          )[event.key as '1' | '2' | '3' | '4'],
        );

        return;
      }

      if (
        isEditing ||
        createMenuOpen ||
        document.querySelector('[role="dialog"][data-state="open"]')
      )
        return;

      if (!createMenuOpen && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setCreateMenuOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createMenuOpen, dispatchCreate, setCreateMenuOpen]);
}
