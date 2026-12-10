import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ModelsProvider } from './context/ModelsContext';
import { UpcomingModelProvider } from './context/UpcomingModelContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import Home from './pages/Home';
import Categories from './pages/Categories';
import CategoryDetail from './pages/CategoryDetail';
import ModelDetail from './pages/ModelDetail';
import Professional from './pages/Professional';
import Dealers from './pages/Dealers';
import ColorFabric from './pages/ColorFabric';
import Contact from './pages/Contact';
import About from './pages/About';
import BoatShows from './pages/BoatShows';
import UpcomingModels from './pages/UpcomingModels';
import ModelCustomizer from './pages/ModelCustomizer';
import DraftCustomizer from './pages/DraftCustomizer';
import AdminDashboard from './pages/AdminDashboard';
import { TL650_3D } from './data/customizer3DBoats';
import './styles/index.css';

const Customizer3DTest = lazy(() => import('./pages/Customizer3DTest'));
const Customizer3D = lazy(() => import('./pages/Customizer3D'));
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';

function AppShell() {
  const { pathname } = useLocation();
  const hideFooter =
    /\/models\/[^/]+\/customize$/.test(pathname) ||
    /^\/customizer-draft\//.test(pathname) ||
    pathname === '/customizer-draft-3d' ||
    pathname.startsWith('/customizer-draft-3d/') ||
    pathname === '/customizer-3d-test' ||
    pathname === '/customizer/infinity-280' ||
    pathname === '/customizer/topline-650';

  return (
    <>
      <ScrollToTop />
      <div className="min-h-screen bg-white">
        <Navbar />
        <AnimatePresence mode="wait">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/categories/:id" element={<CategoryDetail />} />
            <Route path="/models/upcoming" element={<UpcomingModels />} />
            <Route path="/models/:id" element={<ModelDetail />} />
            <Route path="/models/:id/customize" element={<ModelCustomizer variant="orbit" />} />
            <Route path="/customizer-draft/:id" element={<DraftCustomizer />} />
            <Route
              path="/customizer/infinity-280"
              element={
                <Suspense fallback={null}>
                  <Customizer3DTest />
                </Suspense>
              }
            />
            <Route
              path="/customizer/topline-650"
              element={
                <Suspense fallback={null}>
                  <Customizer3D boat={TL650_3D} />
                </Suspense>
              }
            />
            <Route path="/customizer-draft-3d/tl650" element={<Navigate to="/customizer/topline-650" replace />} />
            <Route path="/customizer-draft-3d" element={<Navigate to="/customizer/infinity-280" replace />} />
            <Route path="/customizer-3d-test" element={<Navigate to="/customizer/infinity-280" replace />} />
            <Route path="/professional" element={<Professional />} />
            <Route path="/dealers" element={<Dealers />} />
            <Route path="/boat-shows" element={<BoatShows />} />
            <Route path="/color-fabric" element={<ColorFabric />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/about" element={<About />} />
            <Route path="/login" element={<Login />} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
          </Routes>
        </AnimatePresence>
        {!hideFooter && <Footer />}
      </div>
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <ModelsProvider>
        <UpcomingModelProvider>
          <Router>
            <AppShell />
          </Router>
        </UpcomingModelProvider>
      </ModelsProvider>
    </AuthProvider>
  );
}

export default App;
