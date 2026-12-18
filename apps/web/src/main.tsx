import "geist/dist/css/sans.css";
import "geist/dist/css/mono.css";
import "./sentry";
import React from "react";
import ReactDOM from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { BrowserRouter } from "react-router";
import * as Sentry from "@sentry/react";
import { Toaster } from "sonner";
import App from "./App";
import "./index.css";

const convexUrl = import.meta.env.VITE_CONVEX_URL;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

const root = document.getElementById("root");
if (!root) throw new Error("missing root");

// SENTRY:F02-react-errors
ReactDOM.createRoot(root, {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
}).render(
  <React.StrictMode>
    {convex ? (
      <ConvexProvider client={convex}>
        <BrowserRouter>
          <Sentry.ErrorBoundary fallback={<p className="p-8">A gremlin got the page. Reload to continue.</p>}>
            <App />
            <Toaster theme="dark" />
          </Sentry.ErrorBoundary>
        </BrowserRouter>
      </ConvexProvider>
    ) : (
      <p className="p-8">Set VITE_CONVEX_URL before loading the arena.</p>
    )}
  </React.StrictMode>,
);
