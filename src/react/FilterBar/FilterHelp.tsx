import { useId, useRef, type ReactNode } from 'react';
import { InfoIcon } from '../icons/InfoIcon.js';
import styles from './FilterHelp.module.css';

/** Gap between the button and the sheet, and the least room kept to the viewport's edges. */
const GAP = 6;
const EDGE = 16;

/**
 * ⓘ at the end of the bar: a cheat sheet of the filter syntax, in a native modal `<dialog>`
 * placed under the button like a popover. Escape, ✕ or a click outside closes it, and the
 * browser puts focus back on the button.
 */
export function FilterHelp() {
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  function open() {
    const sheet = dialog.current;
    const anchor = button.current;
    if (!sheet || !anchor) return;
    // Right edges aligned, under the button; CSS caps the size to what's left of the viewport.
    const rect = anchor.getBoundingClientRect();
    sheet.style.setProperty('--_top', `${rect.bottom + GAP}px`);
    sheet.style.setProperty('--_right', `${Math.max(EDGE, innerWidth - rect.right)}px`);
    sheet.showModal();
  }

  function close() {
    dialog.current?.close();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label="Filter help"
        title="Filter help"
        className={styles.button}
        onClick={open}
      >
        <InfoIcon />
      </button>
      {/* A click on the dialog itself (not its content) is a click on the backdrop. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- Escape is the keyboard way out, built into <dialog>. */}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className={styles.dialog}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className={styles.sheet}>
          <header className={styles.header}>
            <h2 id={titleId} className={styles.title}>
              Filters at a glance
            </h2>
            <button type="button" aria-label="Close" className={styles.close} onClick={close}>
              <span aria-hidden="true">✕</span>
            </button>
          </header>
          <p className={styles.lead}>
            Type <Code>column</Code> <Code>operator</Code> <Code>value</Code>, as in{' '}
            <Code>budget &gt; 1000000</Code>, then <Key>Enter</Key>.
          </p>

          <div className={styles.columns}>
            <Section title="Operators">
              <dl className={styles.table}>
                <Term code=":">equals</Term>
                <Term code="~">contains</Term>
                <Term code="!">not equal</Term>
                <Term code=">">
                  more than <Note>numbers, dates</Note>
                </Term>
                <Term code="<">
                  less than <Note>numbers, dates</Note>
                </Term>
                <Term code="$set">has a value</Term>
                <Term code="$none">
                  is empty <Note>or $null</Note>
                </Term>
              </dl>
              <p className={styles.note}>Text matches ignore case.</p>
            </Section>

            <Section title="Combining">
              <ul className={styles.list}>
                <li>
                  Different columns: <b>all</b> must match.
                </li>
                <li>
                  Several <Code>:</Code> or <Code>~</Code> on one column: <b>any</b> may match.
                </li>
                <li>
                  <Code>&gt;</Code> with <Code>&lt;</Code> makes a range.
                </li>
                <li>
                  <Code>!</Code> removes its rows from the rest.
                </li>
              </ul>
            </Section>

            <Section title="Dates">
              <dl className={styles.table}>
                <Term code=": 2026">that year</Term>
                <Term code=": 2026-03">that month</Term>
                <Term code="> 2026-03">after Mar 1, 2026</Term>
                <Term code=": mar">March, any year</Term>
                <Term code="~ 03-10">Mar 10, any year</Term>
              </dl>
            </Section>

            <Section title="Keys">
              <dl className={styles.table}>
                <Term keys={['Enter']}>add the filter</Term>
                <Term keys={['←', '→']}>move across filters</Term>
                <Term keys={['Backspace']}>twice: remove the last one</Term>
                <Term keys={['Esc']}>cancel the edit</Term>
              </dl>
              <p className={styles.note}>
                Column names forgive typos: <Code>bugdet</Code> finds Budget.
              </p>
            </Section>
          </div>
        </div>
      </dialog>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className={styles.heading}>{title}</h3>
      {children}
    </section>
  );
}

/** One line of a two-column table: what to type (code or keys), then what it does. */
function Term({
  code,
  keys,
  children,
}: {
  code?: string;
  keys?: readonly string[];
  children: ReactNode;
}) {
  return (
    <>
      <dt>
        {code !== undefined && <Code>{code}</Code>}
        {keys?.map((key, index) => (
          <Key key={index}>{key}</Key>
        ))}
      </dt>
      <dd>{children}</dd>
    </>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className={styles.code}>{children}</code>;
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className={styles.key}>{children}</kbd>;
}

function Note({ children }: { children: ReactNode }) {
  return <span className={styles.muted}>· {children}</span>;
}
