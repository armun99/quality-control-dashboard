import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  Link,
} from "@tanstack/react-router";
import { Toaster } from "sonner";

import { AuthProvider } from "@/hooks/use-auth";
import { ThemeProvider } from "@/hooks/use-theme";
import { ImmersiveThemeBackground } from "@/components/immersive-theme-background";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-primary">۴۰۴</h1>
        <h2 className="mt-4 text-xl font-semibold">صفحه پیدا نشد</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          صفحه مورد نظر شما وجود ندارد یا حذف شده است.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          بازگشت به خانه
        </Link>
      </div>
    </div>
  );
}

const CHUNK_RELOAD_KEY = "qc_chunk_reload_once";

function isChunkLoadError(error: Error): boolean {
  const msg = `${error?.name ?? ""} ${error?.message ?? ""}`;
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\d]+ failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg)
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const chunkError = isChunkLoadError(error);

  // After a deploy, old tab HTML can point at deleted /assets/*.js hashes (404).
  // One hard reload picks up the new entry bundle.
  useEffect(() => {
    if (!chunkError) return;
    try {
      if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
        sessionStorage.setItem(CHUNK_RELOAD_KEY, "1");
        window.location.reload();
      } else {
        sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      }
    } catch {
      /* ignore */
    }
  }, [chunkError]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">خطایی رخ داد</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {chunkError
            ? "نسخه جدید سایت منتشر شده. در حال بارگذاری مجدد…"
            : "مشکلی پیش آمده است. لطفاً دوباره تلاش کنید."}
        </p>
        <button
          onClick={() => {
            try {
              sessionStorage.removeItem(CHUNK_RELOAD_KEY);
            } catch {
              /* ignore */
            }
            window.location.assign(window.location.href);
          }}
          className="mt-4 rounded-lg bg-primary px-5 py-2.5 text-sm text-primary-foreground"
        >
          تلاش مجدد
        </button>
        <button
          type="button"
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className="mt-3 block w-full text-sm text-muted-foreground hover:text-foreground"
        >
          تلاش نرم
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "پلتفرم کنترل کیفیت پشتیبانی" },
      { name: "description", content: "سامانه ارزیابی و کنترل کیفیت تیم پشتیبانی" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/taraz-icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/taraz-icon.svg" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

const themeBootstrapScript = `
(function () {
  try {
    var saved = localStorage.getItem('taraz-theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = (saved === 'dark' || saved === 'light' || saved === 'legendary')
      ? saved
      : (saved === 'neon-night' ? 'dark' : (prefersDark ? 'dark' : 'light'));
    var root = document.documentElement;
    root.classList.remove('dark', 'legendary', 'neon-night', 'immersive');
    if (theme === 'dark') root.classList.add('dark');
    else if (theme === 'legendary') {
      root.classList.add('dark', 'legendary', 'immersive');
    }
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
  } catch (e) {}
})();
`;

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className="font-sans antialiased">
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <ImmersiveThemeBackground />
          <div className="relative z-[1] min-h-screen bg-transparent">
            <Outlet />
          </div>
          <Toaster position="top-center" dir="rtl" richColors />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
