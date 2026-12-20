import useTheme from '../hooks/useTheme';
import { Icon } from './Icon';

/** Sun/moon toggle. The theme is persisted in localStorage by useTheme. */
export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      className={`theme-toggle theme-toggle--${theme}`}
      onClick={toggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      <span className="theme-toggle__icon theme-toggle__icon--sun">
        <Icon name="sun" size={18} />
      </span>
      <span className="theme-toggle__icon theme-toggle__icon--moon">
        <Icon name="moon" size={18} />
      </span>
    </button>
  );
}
