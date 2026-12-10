import React from 'react';
import './App.css';
import { VideoPlayerApp } from './pages/VideoPlayerApp';
import { CaptureScreen } from './features/liveCapture';
import { SettingsPage } from './pages/SettingsPage';
import { PlaylistWindowApp } from './features/playlist';
import { AnalysisWindowApp } from './pages/AnalysisWindowApp';
import { AnalysisReportPage } from './pages/AnalysisReportPage';
import { ExportProgressWindowApp } from './pages/ExportProgressWindowApp';
import { useAppShellController } from './hooks/useAppShellController';
import {
  EventDetectionWindowScreen,
  FrontTimelineFindScreen,
  CodingPanelWindowScreen,
  TimelineWindowScreen,
} from './features/videoPlayer';

function App() {
  const currentView = useAppShellController();
  if (currentView === 'find') return <FrontTimelineFindScreen />;
  if (currentView === 'live-capture') return <CaptureScreen />;

  // プレイリストウィンドウ（別ウィンドウで開かれた場合）
  if (currentView === 'event-detection') return <EventDetectionWindowScreen />;

  if (currentView === 'playlist') {
    return <PlaylistWindowApp />;
  }

  if (currentView === 'settings') {
    return <SettingsPage />;
  }

  if (currentView === 'analysis') {
    return <AnalysisWindowApp />;
  }

  if (currentView === 'analysis-report') {
    return <AnalysisReportPage />;
  }

  if (currentView === 'export-progress') {
    return <ExportProgressWindowApp />;
  }

  if (currentView === 'coding-panel') {
    return <CodingPanelWindowScreen />;
  }

  if (currentView === 'timeline') {
    return <TimelineWindowScreen />;
  }

  return <VideoPlayerApp />;
}

export default App;
