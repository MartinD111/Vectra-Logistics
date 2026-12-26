"use client";

import { crossAppUrl, Navbar as SharedNavbar } from "@vectra/ui";

// Minimal header: logo (links home) + Sign In only. CMR Manager works for
// signed-out users; signing in just adds history of generated CMRs.
export default function Navbar() {
  return (
    <SharedNavbar
      authHref={crossAppUrl("workspaces", "/auth")}
      profileHref={crossAppUrl("workspaces", "/profile")}
      billingHref={crossAppUrl("workspaces", "/billing")}
      settingsHref={crossAppUrl("workspaces", "/settings")}
      branding={{
        logoSrc: "/logo.png",
        logoDarkSrc: "/logo-white.png",
        title: "VECTRA CMR",
        homeHref: "/",
      }}
    />
  );
}
