import { useCallback, useEffect, useState, type RefObject } from 'react';

/** The cell shown in full. */
export interface OpenCell {
  rowId: string;
  columnId: string;
}

/**
 * The one cell shown in full, if any. Clicking a (non-empty) cell in `root` opens it, closing the
 * one open before; pressing anywhere outside the cells closes it; `close` closes it (Escape).
 *
 * Native listeners, one for the whole table: rows stay memoised (no handler per cell), and the
 * cells stay plain `<td>`s.
 */
export function useOpenCell(root: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState<OpenCell | null>(null);

  useEffect(() => {
    const box = root.current;
    if (!box) return;

    const cellAt = (target: EventTarget | null) => {
      const cell = target instanceof Element ? target.closest('td[data-column]') : null;
      return cell instanceof HTMLElement && box.contains(cell) ? cell : null;
    };

    // `click`, not `pointerdown`: the field that opens takes focus after the browser has moved
    // focus for the press.
    const onClick = (event: MouseEvent) => {
      const cell = cellAt(event.target);
      const rowId = cell?.closest('tr')?.dataset.row;
      const columnId = cell?.dataset.column;
      if (!cell?.textContent || rowId === undefined || columnId === undefined) return;
      setOpen((current) =>
        current?.rowId === rowId && current.columnId === columnId ? current : { rowId, columnId },
      );
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!cellAt(event.target)) setOpen(null);
    };

    box.addEventListener('click', onClick);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      box.removeEventListener('click', onClick);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [root]);

  const close = useCallback(() => {
    setOpen(null);
  }, []);

  return { open, close };
}
