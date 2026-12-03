import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { pageRange } from '../../core/index.js';
import { cx } from '../cx.js';
import styles from './Pager.module.css';

export interface PagerProps {
  /** The page shown, 0-based: the same value as `Table`'s `page`. */
  page: number;
  /** Rows per page: the same value as `Table`'s `pageSize`. */
  pageSize: number;
  /** Rows in all pages, e.g. `useFilteredRows().rows.length`. */
  total: number;
  /** Called with the page asked for, always one that exists. */
  onPageChange: (page: number) => void;
  /**
   * Room is kept for numbers up to this size, so the arrows stay put whatever the page and
   * total. A larger total widens it. Defaults to 10,000.
   */
  widthFor?: number | undefined;
  /**
   * `[` and `]` go to the previous and next page from anywhere on the document, except while
   * typing in a field. Off by default: a document-wide key is the host's call.
   */
  shortcuts?: boolean | undefined;
  /** BCP 47 locale for the numbers. Defaults to the browser's. */
  locale?: string | undefined;
  /** Extra class on the root element — the escape hatch for host styling. */
  className?: string | undefined;
}

/**
 * One compact line: ‹ 101–200 of 9,412 ›. Controlled, so the host can place it anywhere (a
 * footer, a toolbar) and reset the page when the filters, sort or grouping change.
 */
export function Pager({
  page,
  pageSize,
  total,
  onPageChange,
  widthFor = 10_000,
  shortcuts = false,
  locale,
  className,
}: PagerProps) {
  const range = pageRange(page, pageSize, total);
  const format = (count: number) => count.toLocaleString(locale);
  const widest = format(Math.max(total, widthFor));

  const canGoBack = range.page > 0;
  const canGoOn = range.page < range.pageCount - 1;
  const back = () => {
    if (canGoBack) onPageChange(range.page - 1);
  };
  const next = () => {
    if (canGoOn) onPageChange(range.page + 1);
  };

  const onDocumentKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || hasModifier(event)) return;
    if (event.key !== '[' && event.key !== ']') return;
    if (isTypingInto(event.target)) return;
    event.preventDefault();
    if (event.key === '[') back();
    else next();
  });
  useEffect(() => {
    if (!shortcuts) return;
    const listener = (event: KeyboardEvent) => {
      onDocumentKey(event);
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
    };
  }, [shortcuts]);

  return (
    <nav aria-label="Pages" className={cx(styles.root, className)}>
      <PageButton
        label="Previous page"
        shortcut={shortcuts ? '[' : undefined}
        disabled={!canGoBack}
        onClick={back}
      >
        ‹
      </PageButton>
      {/* The hidden, widest text sizes the box; the real one is centred over it. */}
      <span className={styles.range}>
        <span className={styles.sizer} aria-hidden="true">
          {`${widest}–${widest} of ${widest}`}
        </span>
        <span className={styles.text} aria-live="polite">
          {total === 0
            ? 'No rows'
            : `${format(range.start + 1)}–${format(range.end)} of ${format(total)}`}
        </span>
      </span>
      <PageButton
        label="Next page"
        shortcut={shortcuts ? ']' : undefined}
        disabled={!canGoOn}
        onClick={next}
      >
        ›
      </PageButton>
    </nav>
  );
}

interface PageButtonProps {
  label: string;
  shortcut: string | undefined;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

/**
 * `aria-disabled` rather than `disabled`: a disabled button drops focus to the page, so paging
 * to the end with the keyboard would lose your place.
 */
function PageButton({ label, shortcut, disabled, onClick, children }: PageButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-keyshortcuts={shortcut}
      aria-disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={styles.button}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function hasModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}

/**
 * Keys typed here are text, not shortcuts: fields, selects and editable content. Read-only
 * fields (a table's open cell) take no typing, so the shortcuts still work there.
 */
function isTypingInto(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches('input:not([readonly]), textarea:not([readonly]), select'))
  );
}
