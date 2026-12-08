import { CalendarCheck, CalendarDays, FolderKanban, Gift, Inbox, Repeat, Search, Settings, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; mobile: boolean };

export const NAV_ITEMS: NavItem[] = [
  { href: "/today", label: "Today", icon: CalendarCheck, mobile: true },
  { href: "/inbox", label: "Inbox", icon: Inbox, mobile: true },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, mobile: true },
  { href: "/projects", label: "Projects", icon: FolderKanban, mobile: true },
  { href: "/habits", label: "Habits", icon: Repeat, mobile: true },
  { href: "/search", label: "Search", icon: Search, mobile: true },
  // On phones, the Wishlist link sits in the top header (the bottom bar is full).
  { href: "/wishlist", label: "Wishlist", icon: Gift, mobile: false },
  { href: "/settings", label: "Settings", icon: Settings, mobile: false },
];
