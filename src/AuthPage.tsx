import { useState, type FormEvent } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { supabase } from "./lib/supabase";
import ThemeToggle, { type Theme } from "./ThemeToggle";

type AuthMode = "login" | "signup";

const emailRedirectTo = import.meta.env.DEV
  ? "http://localhost:5173"
  : "https://moamoa-app.netlify.app";

function AuthPage({
  initialError,
  theme,
  onToggleTheme,
}: {
  initialError: string | null;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState(initialError || "");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;

    setErrorMessage("");
    setNotice("");
    setIsSubmitting(true);

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo,
          },
        });
        if (error) throw error;

        if (!data.session) {
          setNotice(
            "회원가입 요청이 완료되었습니다. 이메일 인증이 설정되어 있다면 메일함을 확인한 뒤 로그인해 주세요."
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : "인증 요청에 실패했습니다."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage("");
    setNotice("");
  };

  return (
    <main className="auth-page">
      <ThemeToggle
        theme={theme}
        onToggle={onToggleTheme}
        className="auth-theme-toggle"
      />
      <section className="auth-card">
        <div className="auth-brand">
          <div className="logo-icon">M</div>
          <span>MOAMOA</span>
        </div>

        <p className="eyebrow">MY ARCHIVE</p>
        <h1>{mode === "login" ? "다시 만나요" : "모아모아 시작하기"}</h1>
        <p className="auth-description">
          {mode === "login"
            ? "로그인하고 나만의 자료 보관함을 열어보세요."
            : "이메일과 비밀번호로 계정을 만들어 보세요."}
        </p>

        {errorMessage && (
          <p className="auth-message auth-error" role="alert">
            {errorMessage}
          </p>
        )}
        {notice && (
          <p className="auth-message auth-notice" role="status">
            {notice}
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="auth-email">이메일</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <label htmlFor="auth-password">비밀번호</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder="비밀번호를 입력하세요."
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />

          <button
            className="save-button auth-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {mode === "login" ? <LogIn size={17} /> : <UserPlus size={17} />}
            {isSubmitting
              ? "요청 중..."
              : mode === "login"
                ? "로그인"
                : "회원가입"}
          </button>
        </form>

        <div className="auth-switch">
          {mode === "login" ? "아직 계정이 없으신가요?" : "이미 계정이 있으신가요?"}
          <button
            type="button"
            onClick={() => changeMode(mode === "login" ? "signup" : "login")}
          >
            {mode === "login" ? "회원가입" : "로그인"}
          </button>
        </div>
      </section>
    </main>
  );
}

export default AuthPage;
