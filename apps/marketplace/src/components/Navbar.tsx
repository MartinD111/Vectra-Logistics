"use client";

import { crossAppUrl, Navbar as SharedNavbar } from "@vectra/ui";

// Minimal header: logo (links to the board) + Sign In only.
export default function Navbar() {
  return (
    <SharedNavbar
      authHref={crossAppUrl("workspaces", "/auth")}
      branding={{
        logoSrc: "/logo.png",
        logoDarkSrc: "/logo-white.png",
        title: "VECTRA",
        homeHref: "/board",
      }}
    />
  );
}
