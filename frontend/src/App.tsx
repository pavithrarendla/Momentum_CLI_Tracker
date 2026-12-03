import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { ToastProvider } from '@/context/ToastContext'
import { FocusTimerProvider } from '@/context/FocusTimerContext'
import { ProtectedRoute } from '@/components/common/ProtectedRoute'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { LandingPage } from '@/pages/Landing/LandingPage'
import { LoginPage } from '@/pages/Login/LoginPage'
import { RegisterPage } from '@/pages/Register/RegisterPage'
import { ResetPasswordPage } from '@/pages/ResetPassword/ResetPasswordPage'
import { OnboardingPage } from '@/pages/Onboarding/OnboardingPage'
import { DashboardPage } from '@/pages/Dashboard/DashboardPage'
import { GoalsPage } from '@/pages/Goals/GoalsPage'
import { TasksPage } from '@/pages/Tasks/TasksPage'
import { FocusPage } from '@/pages/Focus/FocusPage'
import { ActivityPage } from '@/pages/Activity/ActivityPage'
import { AnalyticsPage } from '@/pages/Analytics/AnalyticsPage'
import { AIInsightsPage } from '@/pages/AIInsights/AIInsightsPage'
import { SettingsPage } from '@/pages/Settings/SettingsPage'

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Landing Page MUST be the default route */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Guided Onboarding for new users */}
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />

      {/* Protected Authenticated Workspace */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute requireOnboardingComplete>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="goals" element={<GoalsPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="focus" element={<FocusPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="ai" element={<AIInsightsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <FocusTimerProvider>
            <AppRoutes />
          </FocusTimerProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
