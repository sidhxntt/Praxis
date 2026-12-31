import type { Metadata } from "next";
import { Dashboard } from "@/components/view/dashboard";

export const metadata: Metadata = {
  title: "Praxis view",
  description: "What Praxis knows about this project.",
};

export default function ViewPage() {
  return <Dashboard />;
}
