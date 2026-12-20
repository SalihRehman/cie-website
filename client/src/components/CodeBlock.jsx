import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';

/*
 * A tiny hand-written tokenizer: no highlighter library. Each language
 * has an ordered list of sticky regexes, and the first match at the current
 * position wins. Tokens become <span class="tok-…"> styled by components.css.
 */
const COMMON = {
  string: /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/y,
  number: /\b\d+(?:\.\d+)?\b/y,
};

const LANGS = {
  bash: [
    ['comment', /#[^\n]*/y],
    ['string', COMMON.string],
    ['keyword', /\b(?:curl|npm|npx|node|git|gh|cd|export|psql|createdb)\b/y],
    ['flag', /(?<=\s)--?[A-Za-z][\w-]*/y],
    ['variable', /\$\{?\w+\}?/y],
  ],
  python: [
    ['comment', /#[^\n]*/y],
    ['string', COMMON.string],
    ['keyword', /\b(?:class|def|return|async|await|import|from|if|else|for|in|None|True|False|self)\b/y],
    ['type', /\b[A-Z][A-Za-z0-9]+\b/y],
    ['number', COMMON.number],
  ],
  http: [
    ['comment', /#[^\n]*/y],
    ['keyword', /\b(?:GET|POST|PUT|PATCH|DELETE)\b/y],
    ['key', /^[A-Za-z-]+(?=:)/my],
    ['variable', /\{[a-z_]+\}|<[a-z_]+>/y],
    ['string', COMMON.string],
  ],
  env: [
    ['comment', /#[^\n]*/y],
    ['key', /^[A-Z][A-Z0-9_]*(?==)/my],
    ['variable', /<[^>\n]+>/y],
    ['string', COMMON.string],
  ],
  sql: [
    ['comment', /--[^\n]*/y],
    ['string', /'(?:[^'\n]|'')*'/y],
    ['keyword', /\b(?:SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|CREATE|TABLE|PRIMARY|KEY|REFERENCES|NOT|NULL|DEFAULT|JOIN|LEFT|ORDER|BY|LIMIT|RETURNING)\b/iy],
    ['number', COMMON.number],
  ],
  json: [
    ['key', /"(?:[^"\\\n]|\\.)*"(?=\s*:)/y],
    ['string', COMMON.string],
    ['keyword', /\b(?:true|false|null)\b/y],
    ['number', COMMON.number],
  ],
  text: [['keyword', /->/y]],
};

function tokenize(code, lang) {
  const rules = LANGS[lang] || LANGS.text;
  const out = [];
  let plain = '';
  let i = 0;

  while (i < code.length) {
    let matched = false;
    for (const [type, re] of rules) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (m && m.index === i && m[0].length) {
        if (plain) {
          out.push({ type: 'plain', value: plain });
          plain = '';
        }
        out.push({ type, value: m[0] });
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      plain += code[i];
      i += 1;
    }
  }
  if (plain) out.push({ type: 'plain', value: plain });
  return out;
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fallback for insecure contexts.
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  document.body.removeChild(area);
}

/**
 * Code block with a language label, copy button and token colouring.
 * @param {{ code: string, lang?: string, title?: string }} props
 */
export default function CodeBlock({ code, lang = 'text', title }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  const tokens = useMemo(() => tokenize(code, lang), [code, lang]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const onCopy = async () => {
    try {
      await copyText(code);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setCopied(false);
    }
  };

  return (
    <figure className="code-block">
      <figcaption className="code-block__header">
        <span className="code-block__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="code-block__title">{title || lang}</span>
        <span className="code-block__lang">{lang}</span>
        <button
          type="button"
          className={`code-block__copy${copied ? ' is-copied' : ''}`}
          onClick={onCopy}
          aria-label={copied ? 'Copied to clipboard' : 'Copy code to clipboard'}
        >
          <Icon name={copied ? 'check' : 'copy'} size={15} />
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </figcaption>
      <pre className="code-block__pre" tabIndex={0}>
        <code>
          {tokens.map((t, idx) =>
            t.type === 'plain' ? (
              t.value
            ) : (
              <span key={idx} className={`tok-${t.type}`}>
                {t.value}
              </span>
            )
          )}
        </code>
      </pre>
    </figure>
  );
}
