"use client";

import { crossAppUrl, Navbar as SharedNavbar } from "@vectra/ui";

// Minimal header: logo (links to the board) + Sign In only.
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
        title: "VECTRA",
        homeHref: "/board",
      }}
    />
  );
}
