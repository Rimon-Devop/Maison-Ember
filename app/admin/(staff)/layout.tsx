import type { ReactNode } from "react";
import { StaffWorkspace } from "@/components/dashboard/workspace";

export default function Layout({ children }: { children: ReactNode }) {
  return <StaffWorkspace>{children}</StaffWorkspace>;
}
