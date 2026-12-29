import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router";
import "./index.css";
import { App } from "./App";
import { signIn, signOut, useSession } from "./lib/session";
import { applyTheme, getTheme } from "./lib/theme";

applyTheme(getTheme());

// Production only: a dev server must not serve cached modules.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }));
}

const queryClient = new QueryClient();

// Session state lives here so App stays a plain function of its props.
function Root() {
  const session = useSession();
  return <App session={session} onSignIn={signIn} onSignOut={signOut} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Root />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
