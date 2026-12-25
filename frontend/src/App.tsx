import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { useAuthStore, watchOtherTabs } from "./stores/authStore";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { AppLayout } from "./components/layout/AppLayout";
import { ToastContainer } from "./components/ui/Toast";
import { ConfirmHost } from "./components/ui/Confirm";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { CalendarPage } from "./pages/CalendarPage";
import { MyShiftsPage } from "./pages/MyShiftsPage";
import { ShiftPotPage } from "./pages/ShiftPotPage";
import { HolidaysPage } from "./pages/HolidaysPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ManagerDashboardPage } from "./pages/manager/ManagerDashboardPage";
import { EmployeesPage } from "./pages/manager/EmployeesPage";
import { StoresPage } from "./pages/manager/StoresPage";
import { RotaBuilderPage } from "./pages/manager/RotaBuilderPage";
import { ReportsPage } from "./pages/manager/ReportsPage";
import { TimesheetsPage } from "./pages/manager/TimesheetsPage";
import { AvailabilityPage } from "./pages/AvailabilityPage";
import { ShiftsToCoverPage } from "./pages/manager/ShiftsToCoverPage";
import { ShiftTemplatesPage } from "./pages/manager/ShiftTemplatesPage";
import { AdminPage } from "./pages/admin/AdminPage";
import { AdminBusinessesPage } from "./pages/admin/AdminBusinessesPage";
import { AdminBusinessPage } from "./pages/admin/AdminBusinessPage";
import { AdminPeoplePage } from "./pages/admin/AdminPeoplePage";
import { AdminPersonPage } from "./pages/admin/AdminPersonPage";
import { AdminPlansPage } from "./pages/admin/AdminPlansPage";
import { AdminBannersPage } from "./pages/admin/AdminBannersPage";
import { AdminBinPage } from "./pages/admin/AdminBinPage";
import { ClosedPage } from "./components/layout/ClosedPage";
import { AdminActivityPage } from "./pages/admin/AdminActivityPage";
import { AdminAnnouncePage } from "./pages/admin/AdminAnnouncePage";
import { AdminSystemPage } from "./pages/admin/AdminSystemPage";
import { RequestsPage } from "./pages/manager/RequestsPage";
import { OnPlan } from "./components/auth/OnPlan";
import { HomeRedirect } from "./components/auth/HomeRedirect";
import { PrivacyPage, SupportPage } from "./pages/LegalPages";
import { watchConnection } from "./lib/connection";
import { keepOffline } from "./lib/offlineCache";
import { RolesPage } from "./pages/manager/RolesPage";
import { PhoneRole } from "./phone/Roles";
import { PhoneOnly } from "./phone/PhoneOnly";
import { PhoneRouter } from "./phone/PhoneRouter";
import { PhoneShiftPage } from "./phone/ShiftPage";
import { PhonePotShift } from "./phone/ShiftPot";
import { PhoneAvailabilityDay } from "./phone/Availability";
import { PhoneSettingsSection } from "./phone/Settings";
import { PhoneHoliday, PhoneWhosOff } from "./phone/Holidays";
import { PhoneRequest } from "./phone/Requests";
import { PhoneCoverShift } from "./phone/Cover";
import { PhoneStore } from "./phone/Stores";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

keepOffline(queryClient, () => useAuthStore.getState().user);
watchConnection(queryClient);

function AppRoutes() {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
    return watchOtherTabs();
  }, [hydrate]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/support" element={<SupportPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<HomeRedirect />} />
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/my-shifts" element={<MyShiftsPage />} />
          <Route path="/availability" element={<OnPlan feature="AVAILABILITY"><AvailabilityPage /></OnPlan>} />
          <Route path="/shift-pot" element={<ShiftPotPage />} />
          <Route path="/holidays" element={<HolidaysPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/manager" element={<ManagerDashboardPage />} />
          <Route path="/manager/employees" element={<EmployeesPage />} />
          <Route path="/manager/stores" element={<StoresPage />} />
          <Route path="/manager/roles" element={<OnPlan feature="ROLES"><RolesPage /></OnPlan>} />
          <Route path="/manager/roles/:id" element={<OnPlan feature="ROLES"><PhoneOnly desktop="/manager/roles"><PhoneRole /></PhoneOnly></OnPlan>} />
          <Route path="/manager/stores/categories" element={<Navigate to="/manager/roles" replace />} />
          <Route path="/manager/rota-builder" element={<RotaBuilderPage />} />
          <Route path="/manager/reports" element={<OnPlan feature="REPORTS"><ReportsPage /></OnPlan>} />
          <Route path="/manager/timesheets" element={<OnPlan feature="TIMESHEETS"><TimesheetsPage /></OnPlan>} />
          <Route path="/manager/shifts-to-cover" element={<ShiftsToCoverPage />} />
          <Route path="/manager/shift-templates" element={<ShiftTemplatesPage />} />
          <Route path="/requests" element={<RequestsPage />} />
          {/* Pages only phones have; on a wider screen each opens the desktop page it belongs to */}
          <Route path="/my-shifts/:id" element={<PhoneOnly desktop="/my-shifts"><PhoneShiftPage /></PhoneOnly>} />
          <Route path="/shift-pot/:id" element={<PhoneOnly desktop="/shift-pot"><PhonePotShift /></PhoneOnly>} />
          <Route path="/availability/:day" element={<OnPlan feature="AVAILABILITY"><PhoneOnly desktop="/availability"><PhoneAvailabilityDay /></PhoneOnly></OnPlan>} />
          <Route path="/holidays/whos-off" element={<PhoneOnly desktop="/holidays"><PhoneWhosOff /></PhoneOnly>} />
          <Route path="/holidays/:key" element={<PhoneOnly desktop="/holidays"><PhoneHoliday /></PhoneOnly>} />
          <Route path="/settings/:section" element={<PhoneOnly desktop={(p) => `/settings#${p.section}`}><PhoneSettingsSection /></PhoneOnly>} />
          <Route path="/requests/:id" element={<PhoneOnly desktop="/requests"><PhoneRequest /></PhoneOnly>} />
          <Route path="/manager/shifts-to-cover/:id" element={<PhoneOnly desktop="/manager/shifts-to-cover"><PhoneCoverShift /></PhoneOnly>} />
          <Route path="/manager/employees/:id" element={<PhoneOnly desktop={(p) => `/manager/employees?person=${p.id}`}><EmployeesPage /></PhoneOnly>} />
          <Route path="/manager/stores/:id" element={<PhoneOnly desktop="/manager/stores"><PhoneStore /></PhoneOnly>} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/businesses" element={<AdminBusinessesPage />} />
          <Route path="/admin/businesses/:id" element={<AdminBusinessPage />} />
          <Route path="/admin/people" element={<AdminPeoplePage />} />
          <Route path="/admin/people/:id" element={<AdminPersonPage />} />
          <Route path="/admin/plans" element={<AdminPlansPage />} />
          <Route path="/admin/banners" element={<AdminBannersPage />} />
          <Route path="/admin/bin" element={<AdminBinPage />} />
          <Route path="/admin/activity" element={<AdminActivityPage />} />
          <Route path="/admin/announce" element={<AdminAnnouncePage />} />
          <Route path="/admin/system" element={<AdminSystemPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PhoneRouter>
        <AppRoutes />
        <ClosedPage />
        <ToastContainer />
        <ConfirmHost />
      </PhoneRouter>
    </QueryClientProvider>
  );
}
