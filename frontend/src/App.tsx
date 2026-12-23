import { Route, Routes } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Research from './pages/Research';
import RedTeam from './pages/RedTeam';
import DataPlatform from './pages/DataPlatform';
import Eval from './pages/Eval';
import Loop from './pages/Loop';
import Annotation from './pages/Annotation';
import Snapshot from './pages/Snapshot';

export default function App() {
  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/research" element={<Research />} />
          <Route path="/redteam" element={<RedTeam />} />
          <Route path="/data" element={<DataPlatform />} />
          <Route path="/eval" element={<Eval />} />
          <Route path="/loop" element={<Loop />} />
          <Route path="/annotation" element={<Annotation />} />
          <Route path="/snapshot" element={<Snapshot />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
    </div>
  );
}
