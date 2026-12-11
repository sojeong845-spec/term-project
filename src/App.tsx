import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import ArchiveApp from "./ArchiveApp";
import AuthPage from "./AuthPage";
import { supabase, supabaseConfigIssues } from "./lib/supabase";
import ThemeToggle, { type Theme } from "./ThemeToggle";
import "./App.css";

const THEME_STORAGE_KEY = "moamoa-theme";

function getInitialTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch (error) {
    console.error("테마 설정을 불러오지 못했습니다.", error);
    return "light";
  }
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(supabase !== null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch (error) {
      console.error("테마 설정을 저장하지 못했습니다.", error);
    }
  };

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setSessionError(null);
      setIsLoading(false);
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSessionError(error.message);
          setUser(null);
        } else {
          setUser(data.session?.user ?? null);
        }
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setSessionError(
          error instanceof Error
            ? error.message
            : "로그인 상태를 확인하지 못했습니다."
        );
        setUser(null);
        setIsLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    if (!supabase) return;

    const { error } = await supabase.auth.signOut();
    if (error) {
      window.alert(`로그아웃하지 못했습니다: ${error.message}`);
    }
  };

  if (!supabase) {
    return (
      <SupabaseSetup theme={theme} onToggleTheme={toggleTheme} />
    );
  }

  if (isLoading) {
    return (
      <div className="auth-page">
        <ThemeToggle
          theme={theme}
          onToggle={toggleTheme}
          className="auth-theme-toggle"
        />
        <div className="auth-loading" role="status">
          로그인 상태를 확인하고 있습니다.
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        initialError={sessionError}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <ArchiveApp
      user={user}
      onSignOut={handleSignOut}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}

function SupabaseSetup({
  theme,
  onToggleTheme,
}: {
  theme: Theme;
  onToggleTheme: () => void;
}) {
  return (
    <div className="auth-page">
      <ThemeToggle
        theme={theme}
        onToggle={onToggleTheme}
        className="auth-theme-toggle"
      />
      <section className="auth-card auth-setup-card">
        <div className="auth-brand">
          <div className="logo-icon">M</div>
          <span>MOAMOA</span>
        </div>
        <p className="eyebrow">SUPABASE CONNECTION</p>
        <h1>Supabase 설정이 필요합니다</h1>
        <p className="auth-description">
          프로젝트 URL과 공개용 키를 설정하면 회원가입과 로그인을 사용할 수
          있습니다.
        </p>
        <ol className="setup-steps">
          <li>
            <code>.env.example</code>을 복사해 <code>.env.local</code> 파일을
            만드세요.
          </li>
          <li>Supabase 대시보드의 Project URL과 anon/publishable key를 입력하세요.</li>
          <li>개발 서버를 재시작하세요. (Netlify 배포는 환경변수도 등록해야 합니다.)</li>
        </ol>
        <pre className="auth-env-example">
          <code>
            VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co{"\n"}
            VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLIC_KEY
          </code>
        </pre>
        <p className="auth-warning">
          {supabaseConfigIssues.join(" ")} service_role 키는 브라우저에 넣지
          마세요.
        </p>
      </section>
    </div>
  );
}

export default App;
