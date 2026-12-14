import { Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import Layout from "./components/Layout";
import { useAuth } from "./context/AuthContext";
import AppointmentsPage from "./pages/AppointmentsPage";
import DoctorDashboard from "./pages/DoctorDashboard";
import FindDoctorsPage from "./pages/FindDoctorsPage";
import ForDoctorsPage from "./pages/ForDoctorsPage";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import PatientDashboard from "./pages/PatientDashboard";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import VideoConsultPage from "./pages/VideoConsultPage";
import OrderMedicinePage from "./pages/OrderMedicinePage";
import MyHealthDashboard from "./pages/MyHealthDashboard";
import SmartMedicineReminder from "./pages/SmartMedicineReminder";
import AIAssistantPage from "./pages/AIAssistantPage";

function Protected({ children, role }: { children: JSX.Element; role?: "patient" | "doctor" }) {
  const { token, role: userRole } = useAuth();
  if (!token) {
    const next = role === "doctor" ? "/doctor" : "/assistant";
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (role && userRole !== role) {
    return <Navigate to={userRole === "doctor" ? "/doctor" : "/assistant"} replace />;
  }
  return children;
}

function LoginRedirect() {
  const { token, role } = useAuth();
  const [params] = useSearchParams();
  if (!token) return <LoginPage />;
  const next = params.get("next");
  if (next && next.startsWith("/")) return <Navigate to={next} replace />;
  return <Navigate to={role === "doctor" ? "/doctor" : "/assistant"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/find-doctors" element={<FindDoctorsPage />} />
      <Route path="/video-consult" element={<VideoConsultPage />} />
      <Route path="/order-medicine" element={<OrderMedicinePage />} />
      <Route path="/for-doctors" element={<ForDoctorsPage />} />
      <Route path="/login" element={<LoginRedirect />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        element={
          <Protected role="patient">
            <Layout />
          </Protected>
        }
      >
        <Route path="assistant" element={<PatientDashboard />} />
        <Route path="ai-assistant" element={<AIAssistantPage />} />
        <Route path="appointments" element={<AppointmentsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="health" element={<MyHealthDashboard />} />
        <Route path="reminders" element={<SmartMedicineReminder />} />
      </Route>

      <Route
        path="/doctor"
        element={
          <Protected role="doctor">
            <Layout />
          </Protected>
        }
      >
        <Route index element={<DoctorDashboard />} />
        <Route path="appointments" element={<AppointmentsPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
