import type { ReactNode } from "react";
import type { Metadata } from "next";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = {
  title: `Reset Your Password | ${siteConfig.name}`,
};

export default function ResetPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
