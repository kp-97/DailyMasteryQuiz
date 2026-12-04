import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./layouts/AppShell";
import { EducatorHomePage } from "./pages/educator/EducatorHomePage";
import { StudentHomePage } from "./pages/student/StudentHomePage";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<AppShell />}>
        <Route index element={<Navigate to="/student" replace />} />
        <Route path="student/*" element={<StudentHomePage />} />
        <Route path="educator/*" element={<EducatorHomePage />} />
        <Route path="*" element={<Navigate to="/student" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
