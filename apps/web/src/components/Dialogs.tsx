'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// In-app message dialogs in place of the browser's own alert/confirm/prompt: they match the app, say plainly what
// happens, and work the same on every phone. Built on <dialog>, which traps focus, closes on Escape and is read out
// as a dialog by screen readers.

type Ask = {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null; // null: an information message with one button
  danger?: boolean;
  input?: { label: string; placeholder?: string; required?: boolean; maxLength?: number };
};
type Open = Ask & { resolve: (v: string | boolean | null) => void };

type Api = {
  /** Resolves true when the person confirms, false when they cancel or press Escape. */
  confirm: (a: Ask) => Promise<boolean>;
  /** A message with one OK button. */
  notify: (a: Omit<Ask, 'cancelLabel' | 'input'>) => Promise<void>;
  /** Asks for a line of text. Resolves null when cancelled. */
  ask: (a: Ask & { input: NonNullable<Ask['input']> }) => Promise<string | null>;
};

const Ctx = createContext<Api | null>(null);

export function useDialogs(): Api {
  const api = useContext(Ctx);
  if (!api) throw new Error('useDialogs must be used inside <DialogProvider>');
  return api;
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [text, setText] = useState('');
  const ref = useRef<HTMLDialogElement>(null);

  const show = useCallback(
    (a: Ask) =>
      new Promise<string | boolean | null>((resolve) => {
        setText('');
        setOpen({ ...a, resolve });
      }),
    []
  );

  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);

  const close = (value: string | boolean | null) => {
    ref.current?.close();
    open?.resolve(value);
    setOpen(null);
  };

  const api: Api = {
    confirm: async (a) => (await show(a)) === true,
    notify: async (a) => {
      await show({ ...a, cancelLabel: null });
    },
    ask: async (a) => {
      const v = await show(a);
      return typeof v === 'string' ? v : null;
    },
  };

  const needsText = !!open?.input?.required && !text.trim();
  return (
    <Ctx.Provider value={api}>
      {children}
      <dialog
        ref={ref}
        aria-labelledby="app-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          close(open?.input ? null : false);
        }}
        className="panel m-auto w-[min(92vw,28rem)] p-0 text-foreground backdrop:bg-black/60"
      >
        {open && (
          <form
            method="dialog"
            className="space-y-4 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (needsText) return;
              close(open.input ? text.trim() : true);
            }}
          >
            <h2 id="app-dialog-title" className="text-xl">
              {open.title}
            </h2>
            {open.message && <div className="text-sm text-slate-300">{open.message}</div>}
            {open.input && (
              <label className="block space-y-1 text-sm">
                <span className="text-slate-300">{open.input.label}</span>
                <input
                  autoFocus
                  value={text}
                  maxLength={open.input.maxLength ?? 200}
                  placeholder={open.input.placeholder}
                  onChange={(e) => setText(e.target.value)}
                  className="w-full rounded-lg border border-line bg-deep px-3 py-2"
                />
              </label>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {open.cancelLabel !== null && (
                <button
                  type="button"
                  onClick={() => close(open.input ? null : false)}
                  className="rounded-lg border border-line px-4 py-2 text-sm"
                >
                  {open.cancelLabel ?? 'Cancel'}
                </button>
              )}
              <button
                type="submit"
                autoFocus={!open.input}
                disabled={needsText}
                className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 ${
                  open.danger ? 'bg-bad text-background' : 'bg-ice text-background'
                }`}
              >
                {open.confirmLabel ?? 'OK'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </Ctx.Provider>
  );
}
