# My Fleet sidebar route

Connected the main My Fleet navigation to the existing tenant-backed vehicle inventory. Fixed the route placement so Next.js serves it at `/fleet` (route-group parentheses do not appear in the URL), kept unrelated sidebar edits intact, and updated the route test.

Verification: focused landing-route test passed, Workspaces TypeScript check passed, scoped whitespace check passed, and the live browser rendered the inventory page. The browser session was signed out during this final check, so authenticated API data was not verified here. No vehicle records were created or changed.
