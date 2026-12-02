import { useEffect, useRef, useState } from 'react';

export interface ActiveTabCreateAction {
  label: string;
  onTrigger: () => void;
}

let currentAction: ActiveTabCreateAction | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function useRegisterTabCreateAction(
  action: ActiveTabCreateAction | null,
  deps: readonly unknown[] = []
) {
  const triggerRef = useRef<(() => void) | null>(action?.onTrigger ?? null);
  triggerRef.current = action?.onTrigger ?? null;
  const label = action?.label ?? null;

  useEffect(() => {
    if (!label) {
      currentAction = null;
      notifyListeners();
      return;
    }

    const registered: ActiveTabCreateAction = {
      label,
      onTrigger: () => triggerRef.current?.(),
    };
    currentAction = registered;
    notifyListeners();

    return () => {
      if (currentAction === registered) {
        currentAction = null;
        notifyListeners();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label, ...deps]);
}

export function useActiveTabCreateAction(): ActiveTabCreateAction | null {
  const [action, setAction] = useState<ActiveTabCreateAction | null>(() => currentAction);

  useEffect(() => {
    const sync = () => setAction(currentAction);
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return action;
}
