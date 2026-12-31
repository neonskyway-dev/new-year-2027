import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { COPY } from '../copy';
import { NAME_LIMIT, addressee, graphemes, nameLength, normalizeName, sanitize } from '../lib/name';

const tidy = (text: string) => graphemes(sanitize(text)).slice(0, NAME_LIMIT).join('');

/** ソフトキーボードが出ている間も、見えている範囲の中に入力欄とボタンを収める */
function useVisibleArea() {
  useEffect(() => {
    const view = window.visualViewport;
    const root = document.documentElement;
    if (!view) return;
    const update = () => {
      const covered = window.innerHeight - view.height > 120;
      root.style.setProperty('--view-h', `${Math.round(view.height)}px`);
      root.style.setProperty('--view-y', `${Math.round(view.offsetTop)}px`);
      root.classList.toggle('is-typing', covered);
    };
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
      root.classList.remove('is-typing');
      root.style.removeProperty('--view-h');
      root.style.removeProperty('--view-y');
      window.scrollTo(0, 0);
    };
  }, []);
}

/** making: すでに映像を見た人が、次の人への贈り物を用意するとき */
export function NameForm({ busy, making, onSubmit }: { busy: boolean; making: boolean; onSubmit: (name: string) => void }) {
  const [value, setValue] = useState('');
  const [full, setFull] = useState(false);
  const composing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();
  useVisibleArea();

  const accept = (raw: string) => {
    setFull(nameLength(sanitize(raw)) > NAME_LIMIT);
    setValue(tidy(raw));
  };
  const name = normalizeName(value);
  const who = addressee(value);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // 変換を確定しただけの Enter では上映しない
    if (composing.current || busy) return;
    const final = normalizeName(input.current?.value ?? value);
    if (!final) {
      input.current?.focus();
      return;
    }
    input.current?.blur();
    onSubmit(final);
  };

  return (
    <section className={`naming${busy ? ' is-busy' : ''}`} aria-busy={busy}>
      <form onSubmit={submit} className="naming-form" noValidate>
        <h1 className="heading">
          {COPY.name.heading.map((line) => <span key={line}>{line}</span>)}
        </h1>
        <p className="description" id={`${hint}-d`}>{COPY.name.description}</p>
        <div className="field">
          <input
            ref={input}
            type="text"
            name="recipient"
            aria-label={COPY.name.label}
            aria-describedby={`${hint}-d ${hint}`}
            placeholder={COPY.name.placeholder}
            value={value}
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-1p-ignore=""
            data-lpignore="true"
            disabled={busy}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={(e) => {
              composing.current = false;
              accept(e.currentTarget.value);
            }}
            onChange={(e) => {
              // 変換中の文字には手を触れない（日本語入力が途切れるため）
              if (composing.current || (e.nativeEvent as InputEvent).isComposing) setValue(e.target.value);
              else accept(e.target.value);
            }}
          />
          <i className="field-line" aria-hidden="true" />
        </div>
        <p className="hint" id={hint} aria-live="polite">
          {full ? COPY.name.limit(NAME_LIMIT) : name ? COPY.name.preview(who.name + who.suffix) : COPY.name.hint}
        </p>
        <button type="submit" className="btn btn-gold" disabled={!name || busy}>
          <span>{making ? COPY.name.make : COPY.name.button}</span>
        </button>
        <p className="note">{COPY.name.note}</p>
      </form>
      <p className="preparing" role="status">{busy ? (making ? COPY.name.wrapping : COPY.name.preparing) : ''}</p>
    </section>
  );
}
