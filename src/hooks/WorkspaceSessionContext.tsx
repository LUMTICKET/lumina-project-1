import { createContext, useContext, type ReactNode } from "react";
import { useWorkspaceSession } from "./useWorkspaceSession";
import type { WorkspaceSession } from "./useWorkspaceSession";

const WorkspaceSessionCtx = createContext<WorkspaceSession | null>(null);

export function WorkspaceSessionProvider({ children }: { children: ReactNode }) {
  const session = useWorkspaceSession();
  return <WorkspaceSessionCtx.Provider value={session}>{children}</WorkspaceSessionCtx.Provider>;
}

export function useWorkspaceSessionContext(): WorkspaceSession {
  const value = useContext(WorkspaceSessionCtx);
  if (!value) {
    throw new Error("useWorkspaceSessionContext must be used inside WorkspaceSessionProvider.");
  }
  return value;
}
