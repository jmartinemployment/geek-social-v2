/** The app's sections, in the order the dashboard and the sidebar list them. The navbar's Dashboard item leads to the dashboard. */
export const APP_SECTIONS = [
  // One screen: it opens ready to write new pieces, and "Earlier posts" at its top opens what an earlier one made.
  { href: "/post", label: "Post", about: "Run AI repurposing workflows, or open earlier runs and see what they made." },
  { href: "/videos", label: "Videos", about: "Turn tool pages into long-form YouTube videos and shorts." },
  { href: "/planner", label: "Calendar", about: "Create and schedule posts manually, or review and move drafts." },
  { href: "/queues", label: "Smart Queues", about: "Weekly posting slots and evergreen recycling into Calendar approval." },
  { href: "/analytics", label: "Analytics", about: "Cross-platform metrics, strategy insights, best times and PDF reports." },
  { href: "/inbox", label: "Inbox", about: "Unified comments queue, team assignments, locks and human-approved replies." },
  { href: "/ideas", label: "Ideas", about: "Trend and competitor listening queue with one-click repurposing." },
  { href: "/brand", label: "Brand Brain", about: "Brand profile, copy policy rules and verified facts." },
  { href: "/team", label: "Team", about: "Workspace members and role permissions." },
  { href: "/library", label: "Media Library", about: "Where your original files are kept." },
  { href: "/uploads", label: "Media Server", about: "Files waiting to be posted." },
  { href: "/ctas", label: "CTA library", about: "The calls to action a run may close an article on." },
  { href: "/accounts", label: "Accounts", about: "The networks your posts go to." },
  { href: "/agency", label: "Clients", about: "Multi-client workspace health, reconnect alerts, failed posts, and one-click switching." },
] as const;
