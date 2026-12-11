import { Moon, Sun } from "lucide-react";

export type Theme = "light" | "dark";

function ThemeToggle({
  theme,
  onToggle,
  className = "",
}: {
  theme: Theme;
  onToggle: () => void;
  className?: string;
}) {
  const isDark = theme === "dark";

  return (
    <button
      className={`theme-toggle ${className}`.trim()}
      type="button"
      aria-label={isDark ? "라이트 모드로 전환" : "다크 모드로 전환"}
      aria-pressed={isDark}
      title={isDark ? "라이트 모드로 전환" : "다크 모드로 전환"}
      onClick={onToggle}
    >
      {isDark ? <Sun size={17} /> : <Moon size={17} />}
      <span>{isDark ? "라이트 모드" : "다크 모드"}</span>
    </button>
  );
}

export default ThemeToggle;
