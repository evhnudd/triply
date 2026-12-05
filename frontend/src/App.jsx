import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import Home from './pages/Home'
import AuthPage from './pages/AuthPage'
import TripDetail from './pages/TripDetail'
import InvitePage from './pages/InvitePage'
import Recommendations from './pages/Recommendations'

export default function App() {
  return <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/recommendations" element={<ProtectedRoute><Recommendations /></ProtectedRoute>} />
    <Route path="/invite/:token" element={<ProtectedRoute><InvitePage /></ProtectedRoute>} />
    <Route path="/trips/:tripId" element={<ProtectedRoute><TripDetail /></ProtectedRoute>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
}
