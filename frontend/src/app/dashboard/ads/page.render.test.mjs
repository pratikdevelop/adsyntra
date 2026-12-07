import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mock, test } from "node:test";

let authState = {
  isLoaded: false,
  isSignedIn: false,
  getToken: async () => null,
};

mock.module("@clerk/nextjs", {
  namedExports: {
    useAuth() {
      return authState;
    },
  },
});

mock.module(new URL("../../../lib/asset-library-api.ts", import.meta.url), {
  namedExports: {
    async listAssets() {
      return [];
    },
  },
});

const { default: AdManagementPage } = await import("./page.tsx");

function renderPage(nextAuthState) {
  authState = nextAuthState;
  return renderToStaticMarkup(createElement(AdManagementPage));
}

test("renders a session-loading state while Clerk is initializing", () => {
  const markup = renderPage({
    isLoaded: false,
    isSignedIn: false,
    getToken: async () => null,
  });

  assert.match(markup, /Loading your session/);
  assert.doesNotMatch(markup, /Connected Ads/);
});

test("renders a sign-in prompt for signed-out visitors", () => {
  const markup = renderPage({
    isLoaded: true,
    isSignedIn: false,
    getToken: async () => null,
  });

  assert.match(markup, /Sign in to view your ads/);
  assert.doesNotMatch(markup, /Export loaded CSV/);
});

test("renders the connected ads shell and initial loading state for signed-in users", () => {
  const markup = renderPage({
    isLoaded: true,
    isSignedIn: true,
    getToken: async () => "test-token",
  });

  assert.match(markup, /Ad Management/);
  assert.match(markup, /Connected Ads/);
  assert.match(markup, /Export loaded CSV/);
  assert.match(markup, /Loading ads and matching creative media/);
});
