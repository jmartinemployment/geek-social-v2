/** The app's sections, in the order the dashboard lists them. The navbar's Dashboard item leads to that list. */
export const APP_SECTIONS = [
  { href: "/runs", label: "Runs", about: "Your runs, and what each one made." },
  { href: "/runs/new", label: "New run", about: "Start a run." },
  { href: "/planner", label: "Planner", about: "Your drafts and posts, and when each one goes out." },
  { href: "/library", label: "Media Library", about: "Where your original files are kept." },
  { href: "/uploads", label: "Media Server", about: "Files waiting to be posted." },
  { href: "/ctas", label: "CTA library", about: "The calls to action a run may close an article on." },
  { href: "/accounts", label: "Accounts", about: "The networks your posts go to." },
] as const;
