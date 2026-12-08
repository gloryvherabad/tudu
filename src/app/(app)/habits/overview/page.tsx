import type { Metadata } from "next";
import { HabitOverviewView } from "./HabitOverviewView";

export const metadata: Metadata = { title: "Habit Overview" };

export default function HabitOverviewPage() {
  return <HabitOverviewView />;
}
