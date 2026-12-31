import { createContext } from "react";

// Set while content is rendered inside the workspace shell.
export const ShellContext = createContext<{ setTitle: (title: string) => void } | null>(null);
