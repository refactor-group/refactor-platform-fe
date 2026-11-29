import type { ReactNode } from "react";
import type { Metadata } from "next";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = {
  title: `Forgot Password | ${siteConfig.name}`,
};

export default function ForgotPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
