import { useState, useEffect } from "react";
import { Route, Routes, Navigate, useNavigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard/Dashboard";
import SessionExpiredModal from "./components/ui/SessionExpiredModal";
import GlobalLoadingBar from "./components/ui/GlobalLoadingBar";
import PerfMeter from "./components/PerfMeter";
import DialogHost from "./components/ui/dialog/DialogHost";
import ChangePassword from "./pages/ChangePassword";
import { ForgotPasswordPage, ResetPasswordPage } from "./pages/Public/PasswordPages";
import ApplicationForm from "./pages/Public/ApplicationForm";
import OnBoardingForm from "./pages/Public/OnBoardingForm";
import AttendanceKiosk from "./pages/Public/AttendanceKiosk";
import SupportPage from "./pages/Public/SupportPage";
// Named LegalNotice (not "PrivacyPolicy") on purpose -- ad blockers'
// filter lists commonly flag any *.js/*.jsx resource whose name contains
// "privacy"/"policy" as a tracking-consent script, which blocked Vite's
// raw dev-mode source request for this file (net::ERR_BLOCKED_BY_CLIENT)
// even though the /privacy-policy route itself (a normal page URL, not a
// bundled asset name) is unaffected.
import LegalNotice from "./pages/Public/LegalNotice";
import MobileSessionBridge from "./pages/Public/MobileSessionBridge";
import AppDownload from "./pages/Public/AppDownload";

const App = () => {
  const navigate = useNavigate();

  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const token = localStorage.getItem("access_token");
    return !!token;
  });

  const [sessionExpired, setSessionExpired] = useState(false);
  const mustChangePassword =
    localStorage.getItem("must_change_password") === "true";

  useEffect(() => {
    const handleSessionExpired = () => {
      localStorage.removeItem("access_token");
      localStorage.removeItem("tokenExpiry");

      setIsAuthenticated(false);
      setSessionExpired(true);
    };

    window.addEventListener("session-expired", handleSessionExpired);

    return () => {
      window.removeEventListener("session-expired", handleSessionExpired);
    };
  }, []);

  const handleSessionConfirm = () => {
    setSessionExpired(false);
    navigate("/login");
  };

  return (
    <>
      <GlobalLoadingBar />
      {/* Speed meter on every screen (superadmin; Alt+P hides it). */}
      <PerfMeter />

      <DialogHost />

      <Routes>
        <Route path="/" element={<Navigate to="/login" />} />
        <Route path="/tytan-application-form" element={<ApplicationForm />} />
        <Route
          path="/tytan-onboarding-form/:token"
          element={<OnBoardingForm />}
        />

        <Route path="/attendance-kiosk" element={<AttendanceKiosk />} />
        {/* Public customer support (no login). */}
        <Route path="/support" element={<SupportPage />} />
        <Route path="/privacy-policy" element={<LegalNotice />} />
        <Route path="/mobile-session" element={<MobileSessionBridge />} />
        <Route path="/get-app" element={<AppDownload />} />
        {/* Forgot password: request the emailed link, then set a new one. */}
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route
          path="/login"
          element={
            isAuthenticated ? (
              mustChangePassword ? (
                <Navigate to="/change-password" replace />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            ) : (
              <Login setIsAuthenticated={setIsAuthenticated} />
            )
          }
        />

        <Route
          path="/change-password"
          element={
            isAuthenticated ? (
              <ChangePassword />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />

        <Route
          path="/dashboard/*"
          element={
            isAuthenticated ? (
              mustChangePassword ? (
                <Navigate to="/change-password" replace />
              ) : (
                <Dashboard />
              )
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />

        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>

      <SessionExpiredModal
        isOpen={sessionExpired}
        onConfirm={handleSessionConfirm}
      />

      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            borderRadius: "12px",
            background: "var(--surface)",
            color: "var(--fg)",
            border: "1px solid var(--border)",
            fontSize: "14px",
          },
          success: {
            duration: 2500,
          },
          error: {
            duration: 3500,
          },
        }}
      />
    </>
  );
};

export default App;
