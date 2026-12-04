import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { StudentProfileProvider } from "./context/StudentProfileContext";
import { AppShell } from "./layouts/AppShell";
import { QuizEditorPage } from "./pages/educator/QuizEditorPage";
import { QuizListPage } from "./pages/educator/QuizListPage";
import { StudentHomePage } from "./pages/student/StudentHomePage";

export function AppRoutes() {
  return (
    <StudentProfileProvider>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<Navigate to="/student" replace />} />
          <Route path="student/*" element={<StudentHomePage />} />
          <Route path="educator" element={<QuizListPage />} />
          <Route path="educator/quizzes/:quizId" element={<QuizEditorPage />} />
          <Route path="educator/*" element={<Navigate to="/educator" replace />} />
          <Route path="*" element={<Navigate to="/student" replace />} />
        </Route>
      </Routes>
    </StudentProfileProvider>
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
