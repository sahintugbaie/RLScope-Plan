import { createContext, useContext, useState, useEffect } from "react";

interface ProjectContextValue {
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
}

const ProjectContext = createContext<ProjectContextValue>({
  activeProjectId: null,
  setActiveProjectId: () => {},
});

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(() =>
    localStorage.getItem("rlscope_active_project") ?? null
  );

  function setActiveProjectId(id: string | null) {
    if (id) localStorage.setItem("rlscope_active_project", id);
    else localStorage.removeItem("rlscope_active_project");
    setActiveProjectIdState(id);
  }

  return (
    <ProjectContext.Provider value={{ activeProjectId, setActiveProjectId }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  return useContext(ProjectContext);
}
