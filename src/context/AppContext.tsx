import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, setApiDemoMode } from "../services/api";
import { supabaseAuthClient } from "../services/supabaseClient";
import type { ThemeMode, UserProfile, Workspace } from "../types";

export interface ToastItem {
  id: string;
  title: string;
  tone: "good" | "bad" | "info" | "warn";
}

interface AppContextValue {
  loadingAuth: boolean;
  authenticated: boolean;
  isDemo: boolean;
  user: UserProfile | null;
  workspace: Workspace | null;
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  toasts: ToastItem[];
  toggleTheme: (origin?: { x: number; y: number }) => void;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  enterDemoMode: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  /** Etapa 69 — 2FA (TOTP): indica que o login precisa do código de verificação. */
  mfaRequired: boolean;
  /** Valida o código TOTP e conclui o login. */
  verifyMfa: (code: string) => Promise<void>;
  signUpWorkspace: (params: {
    workspaceName: string;
    displayName: string;
    email: string;
    password: string;
  }) => Promise<{ needsEmailConfirm: boolean }>;
  signOut: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  notify: (title: string, tone?: ToastItem["tone"]) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyThemeDom(next: ThemeMode) {
  const root = document.documentElement;
  if (next === "dark") {
    root.classList.add("dark");
    root.setAttribute("data-theme", "dark");
  } else {
    root.classList.remove("dark");
    root.setAttribute("data-theme", "light");
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    // Etapa 42 — SSR: não acessa localStorage durante a renderização no servidor.
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("cf_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === "undefined") return "light";
    try {
      const saved = window.localStorage.getItem("cf_theme");
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      // ignore
    }
    return "light";
  });

  useEffect(() => {
    applyThemeDom(theme);
    try {
      localStorage.setItem("cf_theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem("cf_sidebar_collapsed", sidebarCollapsed ? "1" : "0");
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  const notify = useCallback((title: string, tone: ToastItem["tone"] = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleTheme = useCallback(
    (origin?: { x: number; y: number }) => {
      const next: ThemeMode = theme === "light" ? "dark" : "light";
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };

      if (origin && typeof doc.startViewTransition === "function") {
        const vt = doc.startViewTransition(() => {
          applyThemeDom(next);
          setTheme(next);
        });
        vt.ready
          .then(() => {
            const maxR = Math.hypot(
              Math.max(origin.x, window.innerWidth - origin.x),
              Math.max(origin.y, window.innerHeight - origin.y),
            );
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${origin.x}px ${origin.y}px)`,
                  `circle(${maxR}px at ${origin.x}px ${origin.y}px)`,
                ],
              },
              {
                duration: 420,
                easing: "cubic-bezier(0.65, 0, 0.35, 1)",
                pseudoElement: "::view-transition-new(root)",
              },
            );
          })
          .catch(() => {});
      } else {
        setTheme(next);
      }
    },
    [theme],
  );

  const isDemoRef = useRef(isDemo);
  isDemoRef.current = isDemo;
  const bootstrappingRef = useRef(false);
  const loadedUserIdRef = useRef<string | null>(null);
  const profileLoadPromiseRef = useRef<Promise<void> | null>(null);

  const loadRealProfile = useCallback(async () => {
    if (profileLoadPromiseRef.current) {
      return profileLoadPromiseRef.current;
    }

    const task = (async () => {
      try {
        const profile = await api.getSessionProfile();
        loadedUserIdRef.current = profile.user.id;
        setUser(profile.user);
        setWorkspace(profile.workspace);
      } catch (err) {
        // Sessão expirada ou revogada no servidor — limpa token local e volta para login
        if (err instanceof ApiError && err.status === 401) {
          await supabaseAuthClient.auth.signOut({ scope: "local" }).catch(() => {});
          loadedUserIdRef.current = null;
          setUser(null);
          setWorkspace(null);
          throw err;
        }

        // Usuário autenticado sem workspace ainda (403) — executa bootstrap automático com metadata da sessão
        if (err instanceof ApiError && err.status === 403) {
          const { data } = await supabaseAuthClient.auth.getSession();
          const sessionUser = data.session?.user;
          if (!sessionUser) {
            await supabaseAuthClient.auth.signOut({ scope: "local" }).catch(() => {});
            loadedUserIdRef.current = null;
            setUser(null);
            setWorkspace(null);
            throw err;
          }
          const meta = (sessionUser.user_metadata ?? {}) as Record<string, string>;
          const wsName =
            meta.workspace_name || `Empresa de ${sessionUser.email?.split("@")[0] ?? "Gestor"}`;
          const dispName = meta.display_name || sessionUser.email?.split("@")[0] || "Administrador";
          await api.bootstrapWorkspace(wsName, dispName);
          const profile = await api.getSessionProfile();
          loadedUserIdRef.current = profile.user.id;
          setUser(profile.user);
          setWorkspace(profile.workspace);
          return;
        }

        throw err;
      }
    })();

    profileLoadPromiseRef.current = task;
    try {
      await task;
    } finally {
      if (profileLoadPromiseRef.current === task) {
        profileLoadPromiseRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    // Etapa 42 — no servidor não há sessão nem storage: evita tocar no Supabase durante o SSR.
    if (typeof window === "undefined") return;
    let mounted = true;
    (async () => {
      try {
        // Etapa 40 — evita tela presa em carregamento quando a rede/Supabase não responde.
        const sessionPromise = supabaseAuthClient.auth.getSession();
        const timeoutPromise = new Promise<{ data: { session: null } }>((resolve) => {
          window.setTimeout(() => resolve({ data: { session: null } }), 8000);
        });
        const { data } = await Promise.race([sessionPromise, timeoutPromise]);
        if (data.session?.user && mounted) {
          setApiDemoMode(false);
          setIsDemo(false);
          // Etapa 69 — 2FA: sessão em aal1 com fator aal2 exige o código antes de carregar o painel.
          let needsMfa = false;
          try {
            const { data: aal } = await supabaseAuthClient.auth.mfa.getAuthenticatorAssuranceLevel();
            needsMfa = Boolean(aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2");
          } catch {
            needsMfa = false;
          }
          if (needsMfa) {
            setMfaRequired(true);
          } else {
            await loadRealProfile();
          }
        }
      } catch {
        // Sessão inválida ou erro de rede — permanece na tela de login
      } finally {
        if (mounted) setLoadingAuth(false);
      }
    })();

    const { data: sub } = supabaseAuthClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        loadedUserIdRef.current = null;
        if (!isDemoRef.current) {
          setUser(null);
          setWorkspace(null);
        }
      } else if (event === "SIGNED_IN" && session?.user) {
        // Ignora re-emissões de SIGNED_IN disparadas pelo Supabase Auth no visibilitychange ao voltar para a aba
        if (bootstrappingRef.current || isDemoRef.current) return;
        if (loadedUserIdRef.current === session.user.id) return;
        setApiDemoMode(false);
        setIsDemo(false);
        window.setTimeout(() => {
          void loadRealProfile().catch(() => {});
        }, 0);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadRealProfile]);

  const enterDemoMode = useCallback(() => {
    setApiDemoMode(true);
    setIsDemo(true);
    api.getSessionProfile().then((p) => {
      setUser(p.user);
      setWorkspace(p.workspace);
      notify("Modo Demonstração ativo com dados ilustrativos.", "info");
    });
  }, [notify]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setApiDemoMode(false);
      setIsDemo(false);
      const { error } = await supabaseAuthClient.auth.signInWithPassword({ email, password });
      if (error) {
        throw new Error(
          error.message.includes("Invalid login credentials")
            ? "E-mail ou senha incorretos. Confira seus dados e tente novamente."
            : error.message.includes("Email not confirmed")
              ? "Confirme seu e-mail antes de acessar sua conta."
              : "Não foi possível entrar agora. Tente novamente.",
        );
      }
      // Etapa 69 — 2FA: se a conta tem fator TOTP ativo, pede o código antes de entrar.
      try {
        const { data: aal } = await supabaseAuthClient.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
          setMfaRequired(true);
          return;
        }
      } catch {
        // sem MFA configurado no projeto — segue o fluxo normal
      }
      await loadRealProfile();
      notify("Bem-vindo de volta!", "good");
    },
    [loadRealProfile, notify],
  );

  const verifyMfa = useCallback(
    async (code: string) => {
      const clean = code.replace(/\D/g, "");
      if (clean.length !== 6) throw new Error("Informe o código de 6 dígitos do aplicativo autenticador.");
      const factors = await supabaseAuthClient.auth.mfa.listFactors();
      const totp = factors.data?.totp?.[0];
      if (!totp) throw new Error("Nenhum fator 2FA ativo encontrado para esta conta.");
      const { error } = await supabaseAuthClient.auth.mfa.challengeAndVerify({
        factorId: totp.id,
        code: clean,
      });
      if (error) throw new Error("Código inválido ou expirado. Tente novamente.");
      setMfaRequired(false);
      await loadRealProfile();
      notify("Verificação em duas etapas concluída.", "good");
    },
    [loadRealProfile, notify],
  );

  const signUpWorkspace = useCallback(
    async (params: {
      workspaceName: string;
      displayName: string;
      email: string;
      password: string;
    }) => {
      setApiDemoMode(false);
      setIsDemo(false);
      bootstrappingRef.current = true;
      try {
        const { data, error } = await supabaseAuthClient.auth.signUp({
          email: params.email,
          password: params.password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              workspace_name: params.workspaceName,
              display_name: params.displayName,
            },
          },
        });
        if (error) {
          throw new Error(
            error.message.includes("already registered")
              ? "Este e-mail já está cadastrado. Faça login para acessar."
              : "Não foi possível criar a conta. Verifique os dados informados.",
          );
        }

        if (data.session) {
          await api.bootstrapWorkspace(params.workspaceName, params.displayName);
          await loadRealProfile();
          notify("Workspace criado com sucesso!", "good");
          return { needsEmailConfirm: false };
        }

        notify("Conta criada! Verifique sua caixa de entrada para confirmar o acesso.", "info");
        return { needsEmailConfirm: true };
      } finally {
        bootstrappingRef.current = false;
      }
    },
    [loadRealProfile, notify],
  );

  const signOut = useCallback(async () => {
    if (isDemo) {
      setApiDemoMode(false);
      setIsDemo(false);
      setUser(null);
      setWorkspace(null);
      notify("Você saiu do modo demonstração.", "info");
      return;
    }
    try {
      await supabaseAuthClient.auth.signOut();
    } catch {
      // Falha de rede ao encerrar sessão — limpa o estado local mesmo assim.
    }
    loadedUserIdRef.current = null;
    setUser(null);
    setWorkspace(null);
    notify("Sessão encerrada com segurança.", "info");
  }, [isDemo, notify]);

  const refreshWorkspace = useCallback(async () => {
    const profile = await api.getSessionProfile();
    setUser(profile.user);
    setWorkspace(profile.workspace);
  }, []);

  return (
    <AppContext.Provider
      value={{
        loadingAuth,
        authenticated: Boolean(user && workspace),
        isDemo,
        user,
        workspace,
        theme,
        sidebarCollapsed,
        toasts,
        toggleTheme,
        setSidebarCollapsed,
        enterDemoMode,
        signIn,
        mfaRequired,
        verifyMfa,
        signUpWorkspace,
        signOut,
        refreshWorkspace,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp deve ser usado dentro de AppProvider");
  return ctx;
}
