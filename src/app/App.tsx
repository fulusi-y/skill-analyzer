import { useEffect } from 'react';
import { AppProviders } from '@/src/app/providers';
import { WorkbenchPage } from '@/src/pages/WorkbenchPage';
import { useWorkbenchStore } from '@/src/stores/useWorkbenchStore';

export default function App() {
  const selectedProjectId = useWorkbenchStore((s) => s.selectedProjectId);
  const loadWorkspace = useWorkbenchStore((s) => s.loadWorkspace);
  const loadProject = useWorkbenchStore((s) => s.loadProject);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (selectedProjectId) {
      loadProject(selectedProjectId);
    } else {
      useWorkbenchStore.setState({ project: null });
    }
  }, [selectedProjectId, loadProject]);

  return (
    <AppProviders>
      <WorkbenchPage />
    </AppProviders>
  );
}
