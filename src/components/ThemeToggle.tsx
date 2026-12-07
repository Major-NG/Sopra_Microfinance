import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
  variant?: 'mint' | 'surface';
}

export function ThemeToggle({ theme, onToggle, variant = 'surface' }: ThemeToggleProps) {
  const isDark = theme === 'dark';

  const baseClasses =
    variant === 'mint'
      ? 'border-[#173F1E]/20 bg-white/75 text-[#173F1E] hover:bg-white dark:border-white/15 dark:bg-[#122A18]/80 dark:text-[#B5F4C8] dark:hover:bg-[#173F1E]'
      : 'border-[#C6D6CA] bg-[#EEF4EF] text-[#152819] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE] dark:hover:bg-[#162E1D]';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Activer le mode clair' : 'Activer le mode sombre'}
      className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${baseClasses}`}
    >
      {isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-[#FFD11A]" aria-hidden="true" />
          <span>Mode clair</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Mode sombre</span>
        </>
      )}
    </button>
  );
}
