"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";
import { AnimatedToastStack } from "@/components/motion/animated-toast-stack";
import { useAnimatedToastStack } from "@/components/motion/animated-toast-stack/use-animated-toast-stack";
import type { ToastInput } from "@/components/motion/animated-toast-stack/types";

const ToastContext = createContext<(t: ToastInput) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: 1 } },
      }),
  );
  const stack = useAnimatedToastStack({ defaultDuration: 3800, limit: 4 });

  return (
    <QueryClientProvider client={client}>
      <ToastContext.Provider value={stack.showToast}>
        {children}
        <AnimatedToastStack
          toasts={stack.toasts}
          onDismiss={stack.dismissToast}
          onPause={stack.pause}
          onResume={stack.resume}
          position="bottom-right"
          fixed
        />
      </ToastContext.Provider>
    </QueryClientProvider>
  );
}
