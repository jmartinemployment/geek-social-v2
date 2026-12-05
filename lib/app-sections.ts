/** The app's sections, in the order the dashboard and the sidebar list them. The navbar's Dashboard item leads to the dashboard. */
export const APP_SECTIONS = [
  // Runs and New run are one screen: it opens on a new run, and "Open an earlier run" at its top opens any other.
  { href: "/runs/new", label: "Runs", about: "Start a run, or open an earlier one and see what it made." },
  { href: "/planner", label: "Planner", about: "Your drafts and posts, and when each one goes out." },
  { href: "/library", label: "Media Library", about: "Where your original files are kept." },
  { href: "/uploads", label: "Media Server", about: "Files waiting to be posted." },
  { href: "/ctas", label: "CTA library", about: "The calls to action a run may close an article on." },
  { href: "/accounts", label: "Accounts", about: "The networks your posts go to." },
] as const;
