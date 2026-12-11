import type { Metadata } from "next";
import { ListsView } from "./ListsView";

export const metadata: Metadata = { title: "Lists" };

export default function ListsPage() {
  return <ListsView />;
}
