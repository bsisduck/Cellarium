import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function Dialog({ title, children, close, wide = false }: {
  title: string; children: ReactNode; close: () => void; wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const lastTitle = useRef(title);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (lastTitle.current !== title) {
      dialog.current?.querySelector('h2')?.focus();
      if (dialog.current) dialog.current.scrollTop = 0;
      lastTitle.current = title;
    }
  }, [title]);
  return <dialog ref={dialog} aria-labelledby={id} className={wide ? 'study-wide' : undefined}
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="study-dialog-heading">
      <h2 id={id} tabIndex={-1}>{title}</h2>
      <button type="button" className="study-icon" aria-label="Close dialog" onClick={close}><X size={18}/></button>
    </div>
    {children}
  </dialog>;
}
