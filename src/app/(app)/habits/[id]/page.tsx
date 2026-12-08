import type { Metadata } from "next";
import { HabitHistoryView } from "./HabitHistoryView";

export const metadata: Metadata = { title: "Habit" };

export default async function HabitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HabitHistoryView id={id} />;
}
