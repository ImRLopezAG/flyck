import { HomeLayout } from "fumadocs-ui/layouts/home";
import type { ReactNode } from "react";
import { Provider } from "@/components/provider";
import { baseOptions } from "@/lib/layout.shared";

export function Home({ pathname, children }: { pathname: string; children: ReactNode }) {
  return (
    <Provider pathname={pathname} params={{}}>
      <HomeLayout {...baseOptions()} links={[{ text: "Documentation", url: "/docs" }]}>
        {children}
      </HomeLayout>
    </Provider>
  );
}
