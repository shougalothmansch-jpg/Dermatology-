import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { IN_ARTIFACT, loadCaps } from './lib/platform';
import Dashboard from './pages/Dashboard';
import { LearnPage, LibraryPage, StudyRedirect, WritePage } from './pages/Section';
import MorePage from './pages/More';
import ClubPage from './pages/club/ClubPage';
import ConferencesPage from './pages/Conferences';
import ResearchPage from './pages/research/ResearchPage';
import ProtocolEditor from './pages/research/ProtocolEditor';
import ManuscriptPage from './pages/research/Manuscript';
import ProtocolPrint from './pages/research/ProtocolPrint';
const ProjectPage = lazy(() => import('./pages/research/ProjectPage'));
import Settings from './pages/Settings';
import Reader from './pages/study/Reader';

export default function App() {
  // finish saving any PDF text that wasn't done last time (used to find book quotes)
  useEffect(() => {
    const t = setTimeout(() => void import('./lib/bookSearch').then((m) => m.indexPendingPdfs()), 1500);
    // keep devices in step (only does anything once sync is turned on in Settings)
    void import('./lib/sync/engine').then(async (m) => {
      if (IN_ARTIFACT) {
        await loadCaps();
        await m.autoEnableInClaude();
        // textbook PDFs: keep them in Claude and fetch ones added on other devices
        const pdf = await import('./lib/pdfCloud');
        const run = () => void pdf.dropForgotten().then(pdf.syncPdfs);
        run();
        let was = false;
        m.onSyncStatus((st) => {
          if (was && !st.running) run();
          was = st.running;
        });
      }
      m.startAutoSync();
    });
    return () => clearTimeout(t);
  }, []);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="learn" element={<LearnPage />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="write" element={<WritePage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="study" element={<StudyRedirect />} />
        <Route path="read/:fileId" element={<Reader />} />
        <Route path="club" element={<ClubPage />} />
        <Route path="conferences" element={<ConferencesPage />} />
        <Route path="research" element={<ResearchPage />} />
        <Route path="research/:id" element={<ProtocolEditor />} />
        <Route path="research/:id/manuscript" element={<ManuscriptPage />} />
        <Route path="research/p/:projectId" element={<Suspense fallback={null}><ProjectPage /></Suspense>} />
        <Route path="terms" element={<StudyRedirect />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      <Route path="research/:id/print" element={<ProtocolPrint />} />
    </Routes>
  );
}
